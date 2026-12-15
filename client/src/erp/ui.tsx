import { ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useIsFetching } from "@tanstack/react-query";
import { Download, Pencil, Plus, Printer, Search, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { Field, Screen } from "@shared/erp/modules";
import { IMPORTABLE } from "@shared/erp/extras";
import { useQueryClient } from "@tanstack/react-query";
import { api, byId, Cell, Data, done, exportExcel, labelOf, niceDate, Row, rupees, showError, uploadFile, useData, useSave } from "./lib";

export const inputClass = "h-10 w-full rounded-md border border-input bg-card px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring/50";

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-xl border bg-card shadow-sm", className)}>{children}</div>;
}

export function Select({ value, onChange, options, placeholder, className, label }: {
  value: string; onChange: (v: string) => void; options: (string | { value: string; label: string })[]; placeholder?: string; className?: string; label?: string;
}) {
  const [find, setFind] = useState("");
  const all = options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  const long = all.length > 50;
  const shown = long && find ? all.filter((x) => x.value === value || x.label.toLowerCase().includes(find.toLowerCase())) : all;
  const select = (
    <select aria-label={label ?? placeholder} className={cn(inputClass, !long && className)} value={value} onChange={(e) => onChange(e.target.value)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {shown.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
    </select>
  );
  if (!long) return select;
  return (
    <div className={cn("space-y-1", className)}>
      <input type="search" aria-label={`Search ${label ?? placeholder}`} placeholder={`Type a name or code to search ${all.length.toLocaleString("en-IN")}`} className={inputClass}
        value={find} onChange={(e) => {
          setFind(e.target.value);
          // Pick the only remaining match, so it does not have to be chosen again
          const hits = all.filter((x) => x.label.toLowerCase().includes(e.target.value.toLowerCase()));
          if (e.target.value && hits.length === 1) onChange(hits[0].value);
        }} />
      {select}
    </div>
  );
}

const TONES: Record<string, string> = {
  green: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
  red: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300",
  grey: "bg-muted text-muted-foreground",
};
const STATUS_TONE: Record<string, keyof typeof TONES> = {
  Active: "green", Approved: "green", Won: "green", Verified: "green", Paid: "green", Converted: "green", Yes: "green",
  Pending: "amber", "Sent back": "amber", "Part paid": "amber", New: "amber", Submitted: "amber",
  Rejected: "red", Left: "red", Lost: "red", Unpaid: "red", Expired: "red",
};
export function Badge({ text, tone }: { text: string; tone?: keyof typeof TONES }) {
  return <span className={cn("inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", TONES[tone ?? STATUS_TONE[text] ?? "grey"])}>{text}</span>;
}

export function Stat({ label, value, note, onClick }: { label: string; value: ReactNode; note?: string; onClick?: () => void }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className={cn("rounded-xl border bg-card p-4 text-left shadow-sm", onClick && "hover:border-primary transition-colors")}>
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {note && <div className="text-xs text-muted-foreground">{note}</div>}
    </Tag>
  );
}

export type Column = { label: string; value: (r: Row) => Cell; render?: (r: Row) => ReactNode; right?: boolean };
export const textColumn = (label: string, key: string): Column => ({ label, value: (r) => r[key] });
export const moneyColumn = (label: string, key: string): Column => ({ label, value: (r) => Number(r[key] || 0), render: (r) => rupees(r[key]), right: true });

/** Every list in the app: search box, Excel download, optional actions. */
export function DataTable({ name, columns, rows, actions, toolbar, empty = "Nothing here yet.", footer }: {
  name: string; columns: Column[]; rows: Row[]; actions?: (r: Row) => ReactNode; toolbar?: ReactNode; empty?: string; footer?: ReactNode[];
}) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const loading = useIsFetching({ queryKey: ["data"] }) > 0; // never say "nothing here" while the data is still arriving
  const shown = q ? rows.filter((r) => columns.some((c) => String(c.value(r) ?? "").toLowerCase().includes(q.toLowerCase()))) : rows;
  // 50 rows on screen; search, totals and Excel always cover everything
  const pages = Math.max(1, Math.ceil(shown.length / 50)), at = Math.min(page, pages - 1);
  const visible = shown.slice(at * 50, at * 50 + 50);
  const sticky = columns.length > 6; // wide tables keep their first column in view while scrolling sideways
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <div className="relative min-w-40 flex-1 max-w-xs">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <input aria-label={`Search ${name}`} placeholder="Search…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} className={cn(inputClass, "pl-9")} />
        </div>
        {toolbar}
        <Button variant="outline" className="ml-auto" disabled={!shown.length}
          onClick={() => exportExcel(name, columns.map((c) => c.label), shown.map((r) => columns.map((c) => c.value(r)))).catch(showError)}>
          <Download /> Excel
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/50 text-left text-muted-foreground">
              {columns.map((c, i) => <th key={c.label} className={cn("whitespace-nowrap px-3 py-2 font-medium", c.right && "text-right", i === 0 && sticky && "sticky left-0 z-10 bg-muted")}>{c.label}</th>)}
              {actions && <th className="px-3 py-2" />}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                {columns.map((c, i) => <td key={c.label} className={cn("px-3 py-2.5 align-middle", c.right && "text-right tabular-nums", i === 0 && sticky && "sticky left-0 z-10 bg-card")}>{c.render ? c.render(r) : c.value(r)}</td>)}
                {actions && <td className="px-3 py-1.5"><div className="flex justify-end gap-1">{actions(r)}</div></td>}
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={columns.length + 1} className="px-3 py-10 text-center text-muted-foreground">{q ? "No match." : loading ? "Loading…" : empty}</td></tr>}
          </tbody>
          {footer && shown.length > 0 && !q && (
            <tfoot><tr className="border-t bg-muted/50 font-semibold">{footer.map((f, i) => <td key={i} className={cn("px-3 py-2", columns[i]?.right && "text-right tabular-nums")}>{f}</td>)}</tr></tfoot>
          )}
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 border-t p-2 text-sm text-muted-foreground">
          <span>{at * 50 + 1}-{at * 50 + visible.length} of {shown.length.toLocaleString("en-IN")}</span>
          <Button variant="outline" size="sm" disabled={!at} onClick={() => setPage(at - 1)}>Previous</Button>
          <Button variant="outline" size="sm" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</Button>
        </div>
      )}
    </Card>
  );
}

export function Modal({ title, description, onClose, children, wide }: { title: string; description?: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={cn("sm:max-w-xl", wide && "sm:max-w-3xl")}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className={description ? "" : "sr-only"}>{description ?? title}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function FileInput({ value, onChange, photo, capture }: { value?: string; onChange: (url: string) => void; photo?: boolean; capture?: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-3">
      {photo && (value ? <img src={value} alt="Selected photo" className="h-14 w-14 rounded-lg object-cover" /> : <div className="h-14 w-14 rounded-lg bg-muted" />)}
      <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-dashed px-3 text-sm hover:bg-muted">
        <Upload className="h-4 w-4" />
        {busy ? "Uploading…" : value ? "Replace" : photo ? "Add photo" : "Upload file"}
        <input type="file" className="sr-only" accept={photo ? "image/png,image/jpeg,image/webp" : "image/png,image/jpeg,image/webp,application/pdf"}
          capture={capture ? "user" : undefined} disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setBusy(true);
            try { onChange(await uploadFile(file)); } catch (err) { showError(err); }
            setBusy(false);
            e.target.value = "";
          }} />
      </label>
      {value && !photo && <a href={value} target="_blank" rel="noreferrer" className="text-sm text-primary underline">View</a>}
    </div>
  );
}

function FieldInput({ field, value, onChange, data }: { field: Field; value: any; onChange: (v: any) => void; data: Data }) {
  const type = field.type ?? "text";
  if (type === "select") return <Select label={field.label} value={value ?? ""} onChange={onChange} options={[...field.options!]} placeholder="Choose…" />;
  if (type === "ref") {
    return <Select label={field.label} value={value ?? ""} onChange={onChange} placeholder="Choose…"
      options={(data[field.ref!] ?? []).map((r) => ({ value: r.id, label: labelOf(field.ref!, r, data) }))} />;
  }
  if (type === "multiref") {
    const chosen: string[] = value ?? [];
    return (
      <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2">
        {(data[field.ref!] ?? []).map((r) => (
          <label key={r.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={chosen.includes(r.id)} onChange={(e) => onChange(e.target.checked ? [...chosen, r.id] : chosen.filter((x) => x !== r.id))} />
            {labelOf(field.ref!, r, data)}
          </label>
        ))}
      </div>
    );
  }
  if (type === "textarea") return <textarea aria-label={field.label} className={cn(inputClass, "h-20 py-2")} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />;
  if (type === "checkbox") return <input aria-label={field.label} type="checkbox" className="h-5 w-5" checked={!!value} onChange={(e) => onChange(e.target.checked)} />;
  if (type === "file" || type === "photo") return <FileInput value={value} onChange={onChange} photo={type === "photo"} />;
  if (type === "lines") {
    const lines: any[] = value ?? [];
    const set = (i: number, key: string, v: unknown) => onChange(lines.map((l, j) => (j === i ? { ...l, [key]: v } : l)));
    return (
      <div className="space-y-2">
        {lines.map((line, i) => (
          <div key={i} className="flex flex-wrap items-end gap-2 rounded-md border p-2">
            {field.lines!.map((sub) => (
              <div key={sub.key} className="min-w-28 flex-1">
                <div className="mb-1 text-xs text-muted-foreground">{sub.label}</div>
                <FieldInput field={sub} value={line[sub.key]} data={data} onChange={(v) => set(i, sub.key, v)} />
              </div>
            ))}
            <Button type="button" variant="ghost" size="icon" aria-label="Remove row" onClick={() => onChange(lines.filter((_, j) => j !== i))}><X /></Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...lines, {}])}><Plus /> Add row</Button>
      </div>
    );
  }
  return <input aria-label={field.label} className={inputClass} type={type} step={type === "number" ? "any" : undefined} value={value ?? ""}
    onChange={(e) => onChange(type === "number" && e.target.value !== "" ? Number(e.target.value) : e.target.value)} />;
}

export const defaultsFor = (fields: Field[]) => Object.fromEntries(fields.filter((f) => f.default !== undefined).map((f) => [f.key, f.default]));

/** A form built from field descriptions; long forms are split into tabs by section. */
export function RecordForm({ fields, initial, data, onSubmit, submitLabel = "Save", busy }: {
  fields: Field[]; initial?: Partial<Row>; data: Data; onSubmit: (values: any) => void; submitLabel?: string; busy?: boolean;
}) {
  const [values, setValues] = useState<any>(() => ({ ...defaultsFor(fields), ...initial }));
  const sections = Array.from(new Set(fields.map((f) => f.section).filter(Boolean))) as string[];
  const [tab, setTab] = useState(sections[0]);
  const visible = fields.filter((f) => !f.hint?.startsWith("Given automatically") && (!sections.length || f.section === tab));
  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      const missing = fields.find((f) => f.required && (values[f.key] === undefined || values[f.key] === "" || (Array.isArray(values[f.key]) && !values[f.key].length)));
      if (missing) { setTab(missing.section ?? tab); showError(new Error(`Please fill in “${missing.label}”.`)); return; }
      onSubmit(values);
    }}>
      {sections.length > 0 && (
        <div className="flex gap-1 overflow-x-auto border-b">
          {sections.map((s) => (
            <button type="button" key={s} onClick={() => setTab(s)} className={cn("whitespace-nowrap border-b-2 px-3 py-2 text-sm", tab === s ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground")}>{s}</button>
          ))}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {visible.map((f) => (
          <div key={f.key} className={cn(["textarea", "lines", "multiref"].includes(f.type ?? "") && "sm:col-span-2")}>
            <div className="mb-1 text-sm font-medium">{f.label}{f.required && <span className="text-destructive"> *</span>}</div>
            <FieldInput field={f} value={values[f.key]} data={data} onChange={(v) => setValues((s: any) => ({ ...s, [f.key]: v }))} />
            {f.hint && <div className="mt-1 text-xs text-muted-foreground">{f.hint}</div>}
          </div>
        ))}
      </div>
      <div className="flex justify-end"><Button type="submit" disabled={busy}>{busy ? "Saving…" : submitLabel}</Button></div>
    </form>
  );
}

export function fieldColumn(f: Field, data: Data): Column {
  const col: Column = { label: f.label.replace(/ \(₹.*\)$/, ""), value: (r) => r[f.key] };
  if (f.type === "ref") col.value = (r) => labelOf(f.ref!, byId(data[f.ref!], r[f.key]), data);
  else if (f.type === "multiref") col.value = (r) => `${(r[f.key] ?? []).length} selected`;
  else if (f.type === "date") col.value = (r) => niceDate(r[f.key]);
  else if (f.type === "checkbox") col.value = (r) => (r[f.key] ? "Yes" : "No");
  else if (f.type === "file") { col.value = (r) => (r[f.key] ? "Attached" : ""); col.render = (r) => (r[f.key] ? <a className="text-primary underline" href={r[f.key]} target="_blank" rel="noreferrer">View</a> : <span className="text-muted-foreground">—</span>); }
  else if (f.type === "number" && f.label.includes("₹")) { col.value = (r) => Number(r[f.key] || 0); col.render = (r) => rupees(r[f.key]); col.right = true; }
  else if (f.type === "number") col.right = true;
  if (f.key === "status" || f.key === "stage") col.render = (r) => <Badge text={r[f.key] ?? ""} />;
  return col;
}

export function collectionsFor(screen: Screen) {
  const refs = (screen.fields ?? []).flatMap((f) => [f.ref, ...(f.lines ?? []).map((l) => l.ref)]);
  return [screen.collection, ...(screen.reads ?? []), ...refs].filter(Boolean) as string[];
}

/** Adds many records from an Excel sheet: a template with the right headings, a check run first, then the real import. */
function ImportButton({ screen }: { screen: Screen }) {
  const qc = useQueryClient();
  const [result, setResult] = useState<{ rows: Record<string, string>[]; ok: number; errors: { row: number; message: string }[]; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const fields = (screen.fields ?? []).filter((f) => !["file", "photo", "lines", "multiref"].includes(f.type ?? "text"));
  const url = `/api/import/${screen.collection}`;
  const template = () => exportExcel(`${screen.label} import template`, fields.map((f) => f.label), []).catch(showError);
  const read = async (file: File) => {
    setBusy(true);
    try {
      const { readSheet } = await import("read-excel-file/browser");
      const [head, ...body] = (await readSheet(file)) as any[][];
      if (!head || !body.length) throw new Error("The sheet has no rows. Use the template: headings in the first row, one record per row below.");
      const iso = (v: unknown) => (v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}` : String(v ?? ""));
      const rows = body.filter((r) => r.some((c) => c !== null && c !== "" && c !== undefined)).map((r) => Object.fromEntries(head.map((h, i) => [String(h ?? "").trim(), iso(r[i])])));
      const check = await api<{ ok: number; errors: { row: number; message: string }[] }>("POST", url, { rows, dryRun: true });
      setResult({ rows, ...check, name: file.name });
    } catch (e) { showError(e); }
    setBusy(false);
  };
  const commit = async () => {
    if (!result) return;
    setBusy(true);
    try {
      const r = await api<{ ok: number }>("POST", url, { rows: result.rows, dryRun: false });
      await qc.invalidateQueries({ queryKey: ["data"] });
      done(`${r.ok} added${result.errors.length ? `, ${result.errors.length} skipped` : ""}`);
      setResult(null);
    } catch (e) { showError(e); }
    setBusy(false);
  };
  return (
    <>
      <Button variant="outline" onClick={template}><Download /> Template</Button>
      <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-muted">
        <Upload className="h-4 w-4" /> {busy ? "Reading…" : "Import Excel"}
        <input type="file" className="sr-only" accept=".xlsx" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) read(f); e.target.value = ""; }} />
      </label>
      {result && (
        <Modal wide title={`Import ${screen.label}`} description={result.name} onClose={() => setResult(null)}>
          <p className="mb-3 text-sm"><b>{result.ok}</b> row(s) are ready to add. <b>{result.errors.length}</b> row(s) have a problem and will be skipped.</p>
          {result.errors.length > 0 && (
            <ul className="mb-3 max-h-56 space-y-1 overflow-y-auto rounded-md border p-2 text-sm">{result.errors.slice(0, 200).map((e, i) => <li key={i}>Row {e.row}: {e.message}</li>)}</ul>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setResult(null)}>Cancel</Button>
            <Button disabled={busy || !result.ok} onClick={commit}>Add {result.ok} {screen.label.toLowerCase()}</Button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** The standard screen: list, add, edit, delete. Custom screens add filters and row buttons to it. */
export function RecordList({ screen, filter, toolbar, actions, columns, onSaved, validate }: {
  screen: Screen;
  filter?: (r: Row, data: Data) => boolean;
  toolbar?: ReactNode;
  actions?: (r: Row, data: Data) => ReactNode;
  columns?: (base: Column[], data: Data) => Column[];
  onSaved?: (saved: Row, data: Data) => void;
  validate?: (values: any, data: Data) => string | null;
}) {
  const { data, loading, error } = useData(collectionsFor(screen));
  const save = useSave();
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const collection = screen.collection!;
  const fields = screen.fields!;
  const base = fields.filter((f) => f.table).map((f) => fieldColumn(f, data));
  const rows = [...(data[collection] ?? [])].reverse().filter((r) => !filter || filter(r, data));
  if (error) return <Card className="p-6 text-destructive">{error.message}</Card>;
  return (
    <>
      <DataTable name={screen.label} columns={columns ? columns(base, data) : base} rows={rows} empty={loading ? "Loading…" : undefined}
        toolbar={<>{toolbar}{IMPORTABLE.includes(collection) && <ImportButton screen={screen} />}<Button onClick={() => setEditing({})}><Plus /> {screen.addLabel ?? "Add"}</Button></>}
        actions={(r) => (
          <>
            {actions?.(r, data)}
            <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => setEditing(r)}><Pencil /></Button>
            <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => window.confirm("Delete this record?") && save.mutate({ collection, record: r, remove: true })}><Trash2 /></Button>
          </>
        )} />
      {editing && (
        <Modal wide title={editing.id ? `Edit ${screen.label}` : screen.addLabel ?? "Add"} onClose={() => setEditing(null)}>
          <RecordForm fields={fields} initial={editing} data={data} busy={save.isPending}
            onSubmit={(values) => {
              const problem = validate?.(values, data);
              if (problem) return showError(new Error(problem));
              save.mutate({ collection, record: values }, { onSuccess: (saved: any) => { setEditing(null); done("Saved"); onSaved?.(saved, data); } });
            }} />
        </Modal>
      )}
    </>
  );
}

/** A full-screen page that prints on its own (letters, slips, bills, orders). */
export function PrintSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div className="print-root fixed inset-0 z-[100] overflow-auto bg-neutral-700/80 p-3 sm:p-6" style={{ pointerEvents: "auto" }} role="dialog" aria-label={title}>
      <div className="no-print mx-auto mb-3 flex max-w-4xl justify-between gap-2">
        <span className="self-center font-medium text-white">{title}</span>
        <div className="flex gap-2">
          <Button onClick={() => window.print()}><Printer /> Print / Save PDF</Button>
          <Button variant="secondary" onClick={onClose}><X /> Close</Button>
        </div>
      </div>
      <div data-no-translate className="print-page mx-auto max-w-4xl rounded-md bg-white p-6 text-[13px] leading-relaxed text-black shadow-xl sm:p-10">{children}</div>
    </div>,
    document.body,
  );
}

export function PaperTable({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  return (
    <table className="my-3 w-full border-collapse text-[12px]">
      <thead><tr>{head.map((h, i) => <th key={i} className="border border-neutral-400 bg-neutral-100 px-2 py-1 text-left">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="border border-neutral-400 px-2 py-1">{c}</td>)}</tr>)}</tbody>
    </table>
  );
}

export function Letterhead({ company, title, meta }: { company: string; title: string; meta?: ReactNode }) {
  return (
    <header className="mb-4 border-b-2 border-black pb-3 text-center">
      <div className="text-xl font-bold uppercase tracking-wide">{company}</div>
      <div className="text-[11px] text-neutral-600">Plot 12, Sector 44, Gurugram - 122003 · +91 124 400 0000</div>
      <div className="mt-2 text-base font-semibold underline">{title}</div>
      {meta && <div className="mt-1 text-[12px]">{meta}</div>}
    </header>
  );
}

export function Signature({ name = "Authorised Signatory" }: { name?: string }) {
  return <div className="mt-14 flex justify-between"><div className="border-t border-black pt-1">Employee / Receiver</div><div className="border-t border-black pt-1">{name}</div></div>;
}
