import { useMemo, useState } from "react";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { serverNow } from "@/lib/serverTime";
import { useAssignLeads, type DeskLead } from "@/lib/deskQueries";
import { fmtDay, fmtTime } from "@/lib/deskFormat";
import { isClosed, isDemoHost, isNotLifting, queueRank, RANK } from "@shared/leadDesk";

const nameOf = (u: any) => `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email;
const sel = "h-10 rounded-lg border border-border bg-background px-2 text-sm cursor-pointer";

function Num({ label, value, tone, testId }: { label: string; value: number; tone?: string; testId?: string }) {
  return <div className="rounded-lg bg-muted/40 py-1.5 text-center" data-testid={testId}><p className={cn("text-base font-semibold tabular-nums", value ? tone : "")}>{value}</p><p className="text-[10px] leading-tight text-muted-foreground">{label}</p></div>;
}

/**
 * The team behind the leads: who sells (Sales team) and who gives the demos (Vital, Kunal Mishra, Sonia),
 * how many leads each one holds, and a place to hand out the leads nobody owns yet.
 */
export function DeskTeam({ leads, users, canAssign, onOpenOwner, onOpen }: { leads: DeskLead[]; users: any[]; canAssign: boolean; onOpenOwner: (ownerId: string | null) => void; onOpen: (id: string) => void }) {
  const { toast } = useToast();
  const assign = useAssignLeads();
  const now = serverNow();
  const [pick, setPick] = useState<Record<string, string>>({});

  const sellers = useMemo(() => users.filter((u) => u.team === "Sales" || u.leadDeskAccess || leads.some((l) => l.ownerId === u.id)).filter((u) => !isDemoHost(u) || leads.some((l) => l.ownerId === u.id)), [users, leads]);
  const hosts = useMemo(() => users.filter(isDemoHost), [users]);
  const unassigned = useMemo(() => leads.filter((l) => !l.ownerId && !isClosed(l.status)), [leads]);

  const sellerStats = (id: string) => {
    const mine = leads.filter((l) => l.ownerId === id), open = mine.filter((l) => !isClosed(l.status));
    const rank = (l: DeskLead) => queueRank(l, now);
    return {
      total: mine.length, open: open.length,
      overdue: open.filter((l) => [RANK.DEMO_RESULT, RANK.OVERDUE].includes(rank(l) as any)).length,
      never: open.filter((l) => rank(l) === RANK.NEVER).length,
      notLifting: open.filter(isNotLifting).length,
      booked: open.filter((l) => l.status === "Demo Booked").length,
      done: open.filter((l) => l.status === "Demo Done").length,
      won: mine.filter((l) => l.status === "Won").length,
    };
  };
  const hostStats = (id: string) => {
    const mine = leads.filter((l) => l.demoById === id);
    const upcoming = mine.filter((l) => l.status === "Demo Booked" && l.demoAt && new Date(l.demoAt).getTime() > now).sort((a, b) => +new Date(a.demoAt!) - +new Date(b.demoAt!));
    return { upcoming, resultMissing: mine.filter((l) => l.status === "Demo Booked" && queueRank(l, now) === RANK.DEMO_RESULT).length, given: mine.filter((l) => l.status === "Demo Done" || l.status === "Won").length, won: mine.filter((l) => l.status === "Won").length };
  };

  const doAssign = (ids: string[], ownerId: string | null) =>
    assign.mutate({ ids, ownerId }, {
      onSuccess: ({ changed }) => toast({ title: changed ? `${changed} lead${changed === 1 ? "" : "s"} assigned` : "Nothing changed", description: changed ? `Now with ${nameOf(users.find((u) => u.id === ownerId) ?? { firstName: "nobody" })}` : "They already belong to that person" }),
      onError: (e: Error) => toast({ title: "Could not assign", description: e.message, variant: "destructive" }),
    });

  return (
    <div className="space-y-6" data-testid="desk-team">
      <section className="space-y-2">
        <div><h2 className="text-lg font-semibold">Sales team</h2><p className="text-sm text-muted-foreground">Each lead has one owner. The owner calls, tries to sell, and books a demo if the lead is interested.</p></div>
        {sellers.map((u) => { const s = sellerStats(u.id); return (
          <Card key={u.id} className="macos-card border-none" data-testid={`seller-${nameOf(u)}`}><CardContent className="p-3 sm:p-4 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0"><p className="font-semibold truncate">{nameOf(u)}</p><p className="text-xs text-muted-foreground">{s.open} open · {s.total} in all</p></div>
              <Button variant="outline" size="sm" className="min-h-[40px]" onClick={() => onOpenOwner(u.id)} data-testid={`seller-open-${nameOf(u)}`}>See leads</Button>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              <Num label="Overdue" value={s.overdue} tone="text-red-600 dark:text-red-300" />
              <Num label="Never called" value={s.never} tone="text-amber-600 dark:text-amber-300" />
              <Num label="Not lifting" value={s.notLifting} tone="text-red-600 dark:text-red-300" />
              <Num label="Demo booked" value={s.booked} />
              <Num label="Demo done" value={s.done} />
              <Num label="Won" value={s.won} tone="text-green-600 dark:text-green-300" />
            </div>
          </CardContent></Card>
        ); })}
      </section>

      <section className="space-y-2" data-testid="demo-team">
        <div><h2 className="text-lg font-semibold">Demo team</h2><p className="text-sm text-muted-foreground">Vital, Kunal Mishra and Sonia give the demos. When a lead signs up, the demo giver takes it from there: onboarding and setup.</p></div>
        {hosts.map((u) => { const h = hostStats(u.id); return (
          <Card key={u.id} className="macos-card border-none" data-testid={`host-${nameOf(u)}`}><CardContent className="p-3 sm:p-4 space-y-2">
            <div className="flex items-center justify-between gap-3"><p className="font-semibold truncate">{nameOf(u)}</p><p className="text-xs text-muted-foreground">{h.given} demos given · {h.won} won</p></div>
            <div className="grid grid-cols-3 gap-2"><Num label="Upcoming demos" value={h.upcoming.length} /><Num label="Result missing" value={h.resultMissing} tone="text-red-600 dark:text-red-300" /><Num label="Demos given" value={h.given} /></div>
            {h.upcoming.slice(0, 4).map((l) => (
              <button key={l.id} type="button" onClick={() => onOpen(l.id)} className="w-full text-left rounded-lg border px-3 py-2 min-h-[44px] flex items-center justify-between gap-2 hover:bg-muted/40" data-testid={`host-demo-${l.id}`}>
                <span className="text-sm font-medium truncate">{l.name}<span className="text-xs text-muted-foreground font-normal"> · {l.ownerName || "unassigned"}</span></span><span className="text-xs text-muted-foreground shrink-0">{fmtDay(l.demoAt)}, {fmtTime(l.demoAt)}</span>
              </button>
            ))}
          </CardContent></Card>
        ); })}
      </section>

      <section className="space-y-2" data-testid="unassigned">
        <div className="flex items-end justify-between gap-2"><div><h2 className="text-lg font-semibold">Not assigned yet <span className="text-sm font-normal text-muted-foreground">· {unassigned.length}</span></h2><p className="text-sm text-muted-foreground">New leads wait here until someone owns them.</p></div>
          {canAssign && unassigned.length > 1 && (
            <div className="flex items-center gap-2"><select className={sel} aria-label="Assign all to" value={pick.all ?? ""} onChange={(e) => setPick((p) => ({ ...p, all: e.target.value }))} data-testid="assign-all-to"><option value="">Assign all to…</option>{sellers.map((u) => <option key={u.id} value={u.id}>{nameOf(u)}</option>)}</select>
              <Button className="min-h-[40px]" disabled={!pick.all || assign.isPending} onClick={() => doAssign(unassigned.map((l) => l.id), pick.all)} data-testid="assign-all">Assign</Button></div>
          )}
        </div>
        {unassigned.length === 0 && <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground text-center" data-testid="unassigned-empty">Every open lead has an owner.</p>}
        {unassigned.slice(0, 50).map((l) => (
          <div key={l.id} className="rounded-xl border bg-white/60 dark:bg-white/[0.05] p-2.5 flex flex-wrap items-center gap-2" data-testid={`unassigned-${l.id}`}>
            <button type="button" onClick={() => onOpen(l.id)} className="min-w-0 flex-1 text-left min-h-[40px]"><span className="block text-sm font-semibold truncate">{l.name}</span><span className="block text-xs text-muted-foreground">{l.phone} · {l.source} · {l.status}</span></button>
            {canAssign ? (<>
              <select className={sel} aria-label={`Assign ${l.name} to`} value={pick[l.id] ?? ""} onChange={(e) => setPick((p) => ({ ...p, [l.id]: e.target.value }))}><option value="">Choose…</option>{sellers.map((u) => <option key={u.id} value={u.id}>{nameOf(u)}</option>)}</select>
              <Button size="sm" className="min-h-[40px] gap-1.5" disabled={!pick[l.id] || assign.isPending} onClick={() => doAssign([l.id], pick[l.id])} data-testid={`assign-${l.id}`}><UserPlus className="h-4 w-4" />Assign</Button>
            </>) : <span className="text-xs text-muted-foreground">A manager assigns it</span>}
          </div>
        ))}
      </section>
    </div>
  );
}
