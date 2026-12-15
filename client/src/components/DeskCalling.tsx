import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, CheckCircle2, List, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { serverNow } from "@/lib/serverTime";
import { DeskLeadPanel } from "@/components/DeskLeadPanel";
import { followUpState, TONE, TEMP_TONE, STATUS_TONE } from "@/lib/deskFormat";
import type { DeskLead } from "@/lib/deskQueries";
import { isClosed, isOnToday, queueRank, RANK, sortQueue } from "@shared/leadDesk";

const SECTION: Record<number, string> = { [RANK.DEMO_RESULT]: "Demo happened: log the result", [RANK.DEMO_TODAY]: "Demos today", [RANK.OVERDUE]: "Overdue calls", [RANK.LATER_TODAY]: "Later today", [RANK.NEVER]: "Never called", [RANK.WAITING]: "Waiting for their date" };
const sectionOf = (rank: number) => rank;

/** Calling: the queue on one side, ONE lead on the other. Work down the list; "Save & next" moves on. */
export function DeskCalling({ leads, users, selectedId, onSelect }: { leads: DeskLead[]; users: any[]; selectedId: string | null; onSelect: (id: string | null) => void }) {
  const { user } = useAuth();
  const [scope, setScope] = useState<"mine" | "all">(() => (leads.some((l) => l.ownerId === user?.id) ? "mine" : "all"));
  const [view, setView] = useState<"due" | "open" | "closed">("due");
  const [q, setQ] = useState("");
  const [showQueue, setShowQueue] = useState(false);
  const [now, setNow] = useState(serverNow());
  useEffect(() => { const t = setInterval(() => setNow(serverNow()), 60_000); return () => clearInterval(t); }, []);

  const base = useMemo(() => {
    const s = q.trim().toLowerCase();
    return leads.filter((l) => (scope === "all" || l.ownerId === user?.id) && (!s || `${l.name} ${l.phone} ${l.company ?? ""}`.toLowerCase().includes(s)));
  }, [leads, scope, q, user?.id]);
  const counts = useMemo(() => ({
    due: base.filter((l) => !isClosed(l.status) && isOnToday(l, now)).length,
    open: base.filter((l) => !isClosed(l.status)).length,
    closed: base.filter((l) => isClosed(l.status)).length,
  }), [base, now]);
  const queue = useMemo(() => {
    if (view === "closed") return base.filter((l) => isClosed(l.status)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return sortQueue(base.filter((l) => !isClosed(l.status) && (view === "open" || isOnToday(l, now))), now);
  }, [base, view, now]);

  const current = (selectedId ? leads.find((l) => l.id === selectedId) : null) ?? queue[0] ?? null;
  const idx = current ? queue.findIndex((l) => l.id === current.id) : -1;
  const nextAfter = (id: string) => { const i = queue.findIndex((l) => l.id === id); return queue[i + 1]?.id ?? queue.find((l) => l.id !== id)?.id ?? null; };
  const hasNext = !!current && queue.some((l) => l.id !== current.id);

  const tab = (on: boolean) => cn("shrink-0 rounded-lg px-3 h-9 text-sm transition-colors", on ? "bg-background shadow font-medium" : "text-muted-foreground");

  return (
    <div className="grid gap-4 lg:grid-cols-[330px_minmax(0,1fr)]" data-testid="desk-calling">
      <aside className={cn("space-y-3 lg:sticky lg:top-0 lg:self-start", showQueue ? "block" : "hidden lg:block")} data-testid="queue">
        <div className="flex gap-1 rounded-xl border bg-muted/30 p-1" role="tablist" aria-label="Whose leads">
          <button type="button" role="tab" aria-selected={scope === "mine"} onClick={() => setScope("mine")} className={cn(tab(scope === "mine"), "flex-1")} data-testid="scope-mine">My leads</button>
          <button type="button" role="tab" aria-selected={scope === "all"} onClick={() => setScope("all")} className={cn(tab(scope === "all"), "flex-1")} data-testid="scope-all">Everyone's</button>
        </div>
        <div className="flex gap-1 overflow-x-auto rounded-xl border bg-muted/30 p-1" role="tablist" aria-label="Which leads">
          {([["due", "Today", counts.due], ["open", "All open", counts.open], ["closed", "Closed", counts.closed]] as const).map(([id, label, n]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)} className={tab(view === id)} data-testid={`view-${id}`}>{label} <span className="text-xs text-muted-foreground">{n}</span></button>
          ))}
        </div>
        <div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, phone or company" className="pl-9 h-10" data-testid="queue-search" /></div>
        <div className="space-y-1.5 max-h-[60vh] lg:max-h-[calc(100vh-18rem)] overflow-y-auto pr-1" data-testid="queue-list">
          {queue.length === 0 && (
            <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground" data-testid="queue-empty">
              <CheckCircle2 className="h-6 w-6 mx-auto mb-2 text-green-500" />
              {view === "due" ? "Nothing left for today. You're all caught up." : "No leads here."}
              {view === "due" && counts.open > 0 && <button type="button" className="block mx-auto mt-2 text-primary underline" onClick={() => setView("open")}>See all {counts.open} open leads</button>}
            </div>
          )}
          {queue.map((l, i) => {
            const fu = followUpState(l, now);
            const sec = view === "closed" ? -1 : sectionOf(queueRank(l, now));
            const showHead = sec >= 0 && (i === 0 || sec !== sectionOf(queueRank(queue[i - 1], now)));
            return (
              <div key={l.id}>
              {showHead && <p className="px-1 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground" data-testid={`section-${sec}`}>{SECTION[sec]}</p>}
              <button type="button" onClick={() => { onSelect(l.id); setShowQueue(false); }} data-testid={`queue-${l.id}`} aria-current={current?.id === l.id}
                className={cn("w-full text-left rounded-xl border p-2.5 transition-colors min-h-[56px]", current?.id === l.id ? "border-primary bg-primary/5" : "bg-white/60 dark:bg-white/[0.05] hover:bg-muted/50")}>
                <div className="flex items-center gap-2">
                  {l.temperature && <span className={cn("h-2.5 w-2.5 rounded-full shrink-0", TEMP_TONE[l.temperature])} title={l.temperature} />}
                  <span className="font-semibold text-sm truncate">{l.name}</span>
                  <span className="ml-auto text-[11px] text-muted-foreground shrink-0 tabular-nums" title="Touches logged">×{l.frequency}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", STATUS_TONE[l.status])}>{l.status}</span>
                  {(l.attemptsSinceConnect ?? 0) >= 2 && !isClosed(l.status) && <span className="rounded-full bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-300 px-2 py-0.5 text-[10px] font-medium" data-testid={`notlifting-${l.id}`}>Not lifting ×{l.attemptsSinceConnect}</span>}
                  <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-medium", TONE[fu.tone])}>{fu.label}</span>
                  {scope === "all" && l.ownerName && <span className="text-[10px] text-muted-foreground">{l.ownerName}</span>}
                </div>
                {l.nextStep && !isClosed(l.status) && <p className="text-[11px] text-muted-foreground mt-1 truncate" data-testid={`qstep-${l.id}`}>{l.nextStep}</p>}
              </button>
              </div>
            );
          })}
        </div>
      </aside>

      <section className="min-w-0 space-y-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="lg:hidden min-h-[40px] gap-1.5" onClick={() => setShowQueue((s) => !s)} data-testid="toggle-queue"><List className="h-4 w-4" />Queue ({queue.length})</Button>
          {current && idx >= 0 && (
            <div className="flex items-center gap-1 ml-auto" data-testid="queue-position">
              <Button variant="outline" size="icon" className="h-10 w-10" disabled={idx <= 0} onClick={() => onSelect(queue[idx - 1].id)} aria-label="Previous lead"><ChevronLeft className="h-4 w-4" /></Button>
              <span className="text-sm text-muted-foreground tabular-nums px-1">{idx + 1} of {queue.length}</span>
              <Button variant="outline" size="icon" className="h-10 w-10" disabled={idx >= queue.length - 1} onClick={() => onSelect(queue[idx + 1].id)} aria-label="Next lead" data-testid="next-lead"><ChevronRight className="h-4 w-4" /></Button>
            </div>
          )}
        </div>
        {current ? (
          <DeskLeadPanel
            key={current.id}
            lead={current}
            users={users}
            hasNext={hasNext}
            onDeleted={() => onSelect(nextAfter(current.id))}
            onSaved={(_saved, goNext) => { if (goNext) onSelect(nextAfter(current.id)); }}
          />
        ) : (
          <div className="rounded-2xl border border-dashed p-10 text-center text-muted-foreground" data-testid="no-lead">No lead to show. Add leads from the <b>Add leads</b> tab.</div>
        )}
      </section>
    </div>
  );
}
