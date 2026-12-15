import { useMemo, useState } from "react";
import { Download, Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { serverNow } from "@/lib/serverTime";
import { useToast } from "@/hooks/use-toast";
import { followUpState, fmtWhen, relative, TONE, STATUS_TONE, TEMP_TONE } from "@/lib/deskFormat";
import { useAssignLeads, type DeskLead } from "@/lib/deskQueries";
import { DESK_STATUSES, DESK_TEMPS, isClosed, queueRank, RANK } from "@shared/leadDesk";

const sel = "h-10 rounded-lg border border-border bg-background px-2 text-sm cursor-pointer";

/** Every lead in one list with filters; click one to work on it. Managers can download what they see. */
export function DeskAllLeads({ leads, users = [], canAssign = false, initialOwnerId = null, onOpen }: { leads: DeskLead[]; users?: any[]; canAssign?: boolean; initialOwnerId?: string | null; onOpen: (id: string) => void }) {
  const { toast } = useToast();
  const assign = useAssignLeads();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [assignTo, setAssignTo] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [temp, setTemp] = useState("");
  const [owner, setOwner] = useState(() => (initialOwnerId ? leads.find((l) => l.ownerId === initialOwnerId)?.ownerName ?? "" : ""));
  const [source, setSource] = useState("");
  const [when, setWhen] = useState("");
  const now = serverNow();
  const owners = useMemo(() => Array.from(new Set(leads.map((l) => l.ownerName || "Unassigned"))).sort(), [leads]);
  const sources = useMemo(() => Array.from(new Set(leads.map((l) => l.source))).sort(), [leads]);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return leads.filter((l) => {
      if (s && !`${l.name} ${l.phone} ${l.company ?? ""} ${l.email ?? ""}`.toLowerCase().includes(s)) return false;
      if (status && l.status !== status) return false;
      if (temp && l.temperature !== temp) return false;
      if (owner && (l.ownerName || "Unassigned") !== owner) return false;
      if (source && l.source !== source) return false;
      const r = queueRank(l, now);
      if (when === "overdue" && r !== RANK.DEMO_RESULT && r !== RANK.OVERDUE) return false;
      if (when === "today" && r !== RANK.DEMO_TODAY && r !== RANK.LATER_TODAY) return false;
      if (when === "never" && r !== RANK.NEVER) return false;
      if (when === "notlifting" && (isClosed(l.status) || (l.attemptsSinceConnect ?? 0) < 2)) return false;
      if (when === "nodemo" && !(l.status === "Demo Booked" && !l.demoAt)) return false;
      if (when === "open" && isClosed(l.status)) return false;
      return true;
    });
  }, [leads, q, status, temp, owner, source, when, now]);

  const shown = rows.slice(0, 500);
  const allOn = shown.length > 0 && shown.every((l) => selected.has(l.id));
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const people = useMemo(() => users.filter((u) => u.team === "Sales" || u.leadDeskAccess || leads.some((l) => l.ownerId === u.id)), [users, leads]);
  const doAssign = () => assign.mutate({ ids: Array.from(selected), ownerId: assignTo === "none" ? null : assignTo }, {
    onSuccess: ({ changed }) => { toast({ title: changed ? `${changed} lead${changed === 1 ? "" : "s"} assigned` : "Nothing changed" }); setSelected(new Set()); setAssignTo(""); },
    onError: (e: Error) => toast({ title: "Could not assign", description: e.message, variant: "destructive" }),
  });
  const box = (id: string, name: string) => <input type="checkbox" className="h-5 w-5 shrink-0 accent-[hsl(var(--primary))] cursor-pointer" checked={selected.has(id)} onChange={() => toggle(id)} onClick={(e) => e.stopPropagation()} aria-label={`Select ${name}`} data-testid={`pick-${id}`} />;

  const download = () => {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = ["Name", "Phone", "Company", "Source", "Owner", "Status", "Temperature", "Touches", "Connected", "Last touch", "Next follow-up"];
    const body = rows.map((l) => [l.name, l.phone, l.company, l.source, l.ownerName, l.status, l.temperature, l.frequency, l.connectedCount, l.lastTouchAt, l.nextFollowUpAt].map(esc).join(","));
    const url = URL.createObjectURL(new Blob([[head.map(esc).join(","), ...body].join("\n")], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = "lead-desk.csv"; a.click(); URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3" data-testid="desk-all">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, company, email" className="pl-9 h-10" data-testid="all-search" /></div>
        <select className={sel} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" data-testid="f-status"><option value="">Any status</option>{DESK_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        <select className={sel} value={temp} onChange={(e) => setTemp(e.target.value)} aria-label="Temperature" data-testid="f-temp"><option value="">Any temperature</option>{DESK_TEMPS.map((s) => <option key={s}>{s}</option>)}</select>
        <select className={sel} value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Owner" data-testid="f-owner"><option value="">Everyone</option>{owners.map((s) => <option key={s}>{s}</option>)}</select>
        <select className={sel} value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source" data-testid="f-source"><option value="">Any source</option>{sources.map((s) => <option key={s}>{s}</option>)}</select>
        <select className={sel} value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Follow-up" data-testid="f-when"><option value="">Any follow-up</option><option value="open">Open only</option><option value="overdue">Overdue</option><option value="today">Due today</option><option value="never">Never contacted</option><option value="notlifting">Not lifting</option><option value="nodemo">Demo time missing</option></select>
        <Button variant="outline" className="h-10 gap-2" onClick={download} data-testid="download"><Download className="h-4 w-4" /><span className="hidden sm:inline">Download</span></Button>
      </div>
      <p className="text-sm text-muted-foreground" data-testid="all-count">{rows.length} of {leads.length} leads</p>
      {canAssign && selected.size > 0 && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border bg-background/95 backdrop-blur p-2.5 shadow" data-testid="assign-bar">
          <span className="text-sm font-medium">{selected.size} selected</span>
          <select className={sel} value={assignTo} onChange={(e) => setAssignTo(e.target.value)} aria-label="Assign to" data-testid="assign-to"><option value="">Assign to…</option>{people.map((u) => <option key={u.id} value={u.id}>{`${u.firstName || ""} ${u.lastName || ""}`.trim()}</option>)}<option value="none">Nobody (unassign)</option></select>
          <Button className="min-h-[40px] gap-1.5" disabled={!assignTo || assign.isPending} onClick={doAssign} data-testid="assign-go"><UserPlus className="h-4 w-4" />Assign</Button>
          <Button variant="ghost" className="min-h-[40px]" onClick={() => setSelected(new Set())}>Clear</Button>
        </div>
      )}

      {/* Phones: cards. Larger screens: a table. */}
      <div className="grid gap-2 md:hidden" data-testid="all-cards">
        {rows.slice(0, 200).map((l) => { const fu = followUpState(l, now); return (
          <div key={l.id} className="flex items-start gap-2">{canAssign && <span className="pt-4 pl-1">{box(l.id, l.name)}</span>}
          <button type="button" onClick={() => onOpen(l.id)} className="flex-1 min-w-0 text-left rounded-xl border bg-white/70 dark:bg-white/[0.05] p-3 min-h-[64px]" data-testid={`all-row-${l.id}`}>
            <div className="flex items-center gap-2">{l.temperature && <span className={cn("h-2.5 w-2.5 rounded-full", TEMP_TONE[l.temperature])} />}<span className="font-semibold truncate">{l.name}</span><span className="ml-auto text-xs text-muted-foreground">×{l.frequency}</span></div>
            <div className="flex flex-wrap items-center gap-1.5 mt-1.5"><span className={cn("rounded-full px-2 py-0.5 text-[11px]", STATUS_TONE[l.status])}>{l.status}</span><span className={cn("rounded-full border px-2 py-0.5 text-[11px]", TONE[fu.tone])}>{fu.label}</span><span className="text-[11px] text-muted-foreground">{l.ownerName || "Unassigned"}</span>{(l.attemptsSinceConnect ?? 0) >= 2 && !isClosed(l.status) && <span className="rounded-full bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-300 px-2 py-0.5 text-[11px]">Not lifting ×{l.attemptsSinceConnect}</span>}</div>{l.nextStep && !isClosed(l.status) && <p className="text-xs text-muted-foreground mt-1">{l.nextStep}</p>}
          </button></div>); })}
      </div>
      <div className="hidden md:block rounded-xl border overflow-hidden bg-white/60 dark:bg-white/[0.04]">
        <table className="w-full text-sm" data-testid="all-table">
          <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground"><tr>
            {canAssign && <th className="px-3 py-2 w-8"><input type="checkbox" className="h-5 w-5 accent-[hsl(var(--primary))] cursor-pointer" checked={allOn} onChange={() => setSelected(allOn ? new Set() : new Set(shown.map((l) => l.id)))} aria-label="Select all shown" data-testid="pick-all" /></th>}
            <th className="text-left px-3 py-2">Lead</th><th className="text-left px-3 py-2">Status</th><th className="text-left px-3 py-2">Owner</th><th className="text-right px-3 py-2">Touches</th><th className="text-left px-3 py-2">Last touch</th><th className="text-left px-3 py-2">Next follow-up</th></tr></thead>
          <tbody>
            {rows.slice(0, 500).map((l) => { const fu = followUpState(l, now); return (
              <tr key={l.id} onClick={() => onOpen(l.id)} className="border-t cursor-pointer hover:bg-muted/40" data-testid={`all-row-${l.id}`}>
                {canAssign && <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>{box(l.id, l.name)}</td>}
                <td className="px-3 py-2"><div className="flex items-center gap-2">{l.temperature && <span className={cn("h-2.5 w-2.5 rounded-full shrink-0", TEMP_TONE[l.temperature])} />}<div className="min-w-0"><p className="font-medium truncate max-w-[260px]">{l.name}</p><p className="text-xs text-muted-foreground">{l.phone}{l.company ? ` · ${l.company}` : ""}</p></div></div></td>
                <td className="px-3 py-2"><Badge className={cn("text-[11px] hover:opacity-100", STATUS_TONE[l.status])}>{l.status}</Badge>{(l.attemptsSinceConnect ?? 0) >= 2 && !isClosed(l.status) && <p className="text-[11px] text-red-600 dark:text-red-300 mt-0.5">Not lifting ×{l.attemptsSinceConnect}</p>}</td>
                <td className="px-3 py-2 text-muted-foreground">{l.ownerName || "Unassigned"}</td>
                <td className="px-3 py-2 text-right tabular-nums font-semibold">{l.frequency}</td>
                <td className="px-3 py-2 text-xs text-muted-foreground">{l.lastTouchAt ? <>{relative(l.lastTouchAt)}<br />{fmtWhen(l.lastTouchAt)}</> : "never"}</td>
                <td className="px-3 py-2"><span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium", TONE[fu.tone])}>{fu.label}</span>{l.nextStep && !isClosed(l.status) && <p className="text-xs text-muted-foreground mt-1 max-w-[220px]">{l.nextStep}</p>}</td>
              </tr>); })}
          </tbody>
        </table>
      </div>
      {rows.length > 200 && <p className="text-xs text-muted-foreground">Showing the first {Math.min(rows.length, 500)}. Use the filters to narrow down.</p>}
    </div>
  );
}
