import { useCallback, useMemo } from "react";
import { useLocation, useSearch } from "wouter";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { useUsers } from "@/lib/queries";
import { useDeskLeads } from "@/lib/deskQueries";
import { RestrictedNotice } from "@/components/RestrictedNotice";
import { DeskCalling } from "@/components/DeskCalling";
import { DeskAllLeads } from "@/components/DeskAllLeads";
import { DeskOverview } from "@/components/DeskOverview";
import { DeskAdd } from "@/components/DeskAdd";
import { DeskTeam } from "@/components/DeskTeam";
import { perms } from "@shared/roles";

const TABS = [["calling", "Calling"], ["all", "All leads"], ["overview", "Overview"], ["team", "Team"], ["add", "Add leads"]] as const;
type Tab = (typeof TABS)[number][0];

/** The Sales team's calling workspace: one lead at a time, a dated history for every touch, and a bird's-eye view for managers. */
export default function LeadDesk() {
  const { user } = useAuth();
  const allowed = perms.leadDeskAccess(user as any);
  const [, setLocation] = useLocation();
  const search = useSearch();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const tab = (TABS.some(([t]) => t === params.get("tab")) ? params.get("tab") : "calling") as Tab;
  const leadId = params.get("lead");
  const ownerFilter = params.get("owner");
  const { data: leads = [], isLoading } = useDeskLeads(allowed);
  const { data: users = [] } = useUsers();

  // The address holds the tab and the lead, so a refresh or a shared link lands in the same place
  const go = useCallback((next: { tab?: Tab; lead?: string | null; owner?: string | null }) => {
    const q = new URLSearchParams();
    const t = next.tab ?? tab;
    if (t !== "calling") q.set("tab", t);
    const l = next.lead === undefined ? leadId : next.lead;
    if (l && t === "calling") q.set("lead", l);
    if (next.owner && t === "all") q.set("owner", next.owner);
    setLocation(`/desk${q.toString() ? `?${q}` : ""}`, { replace: true });
  }, [tab, leadId, setLocation]);

  if (!allowed) return <RestrictedNotice message="The Lead Desk is for the Sales team, the Chief of Staff and founders. Ask a founder to switch it on for you." />;
  if (isLoading) return <div className="flex items-center justify-center h-[50vh]"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;

  return (
    <div className="space-y-4 animate-in fade-in duration-500" data-testid="lead-desk">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Lead Desk</h1>
        <p className="text-muted-foreground">Call, log what happened, set the next follow-up. Every touch is stamped with the time and counted.</p>
      </div>
      <div className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-muted/30 p-1 w-full sm:w-fit" role="tablist" aria-label="Lead Desk" data-testid="desk-tabs">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => go({ tab: id })} data-testid={`desk-tab-${id}`}
            className={cn("shrink-0 rounded-lg px-4 h-10 text-sm transition-colors", tab === id ? "bg-background shadow font-medium" : "text-muted-foreground hover:text-foreground")}>
            {label}{id === "all" && <span className="ml-1.5 text-xs text-muted-foreground">{leads.length}</span>}
          </button>
        ))}
      </div>
      {tab === "calling" && <DeskCalling leads={leads} users={users as any[]} selectedId={leadId} onSelect={(id) => go({ lead: id })} />}
      {tab === "all" && <DeskAllLeads key={ownerFilter ?? "all"} leads={leads} users={users as any[]} canAssign={perms.assignDeskLeads(user as any)} initialOwnerId={ownerFilter} onOpen={(id) => go({ tab: "calling", lead: id })} />}
      {tab === "overview" && <DeskOverview leads={leads} onOpen={(id) => go({ tab: "calling", lead: id })} />}
      {tab === "team" && <DeskTeam leads={leads} users={users as any[]} canAssign={perms.assignDeskLeads(user as any)} onOpenOwner={(id) => go({ tab: "all", owner: id })} onOpen={(id) => go({ tab: "calling", lead: id })} />}
      {tab === "add" && <DeskAdd users={users as any[]} onOpen={(id) => go({ tab: "calling", lead: id })} onStart={() => go({ tab: "calling", lead: null })} />}
    </div>
  );
}
