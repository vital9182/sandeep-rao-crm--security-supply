import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, Plus, Pause, Play, Trash2, Repeat } from "lucide-react";
import { useIsFounder, useAuth } from "@/lib/auth";
import { perms } from "@shared/roles";
import { useUsers } from "@/lib/queries";
import { useParties } from "@/lib/parties";
import { useRecurringTasks, useToggleRecurringTask, useDeleteRecurringTask } from "@/lib/serviceQueries";
import { RestrictedNotice } from "@/components/RestrictedNotice";
import { fullName } from "@/lib/assignee";
import { repeatLabel } from "@shared/schedule";
import { cn } from "@/lib/utils";
import type { RecurringTask } from "@shared/schema";

const when = (t: RecurringTask) => repeatLabel(t as any);

/**
 * The list of repeating tasks (pause, resume, delete). Shown as the "Repeating" view of the Global
 * Board; new ones are made with Add Story -> Repeat.
 */
export function RepeatingTaskList() {
  const isFounder = useIsFounder();
  const { user } = useAuth();
  const { data: tasks = [], isLoading } = useRecurringTasks(true);
  const { labelOf } = useParties();
  const { data: users = [] } = useUsers();
  const toggle = useToggleRecurringTask();
  const remove = useDeleteRecurringTask();
  const [confirming, setConfirming] = useState<string | null>(null);


  const who = (t: RecurringTask) =>
    t.team ? `Everyone in ${t.team}${(t.excludeIds || []).length ? ` except ${(t.excludeIds || []).map((id) => fullName((users as any[]).find((u) => u.id === id)) || "someone").join(", ")}` : ""}` : t.assigneeIds.map((id) => fullName((users as any[]).find((u) => u.id === id)) || "Unknown").join(", ");

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {perms.manageAllRepeating(user) || perms.isTeamLead(user) ? "Each repeating task puts a fresh story on the board for its people on the chosen days." : "Your repeating tasks. Each puts a fresh story on your board on the chosen days."}{" "}
        To add one, use <span className="font-medium text-foreground">Add Story</span> and turn on <span className="font-medium text-foreground">Repeat</span>.
      </p>

      {isLoading && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>}
      {!isLoading && tasks.length === 0 && (
        <p className="text-center text-muted-foreground py-12">No repeating tasks yet. Use "Add Story" and choose how often it repeats.</p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 [&>*]:min-w-0">
        {(tasks as RecurringTask[]).map((t) => (
          <Card key={t.id} className={cn("macos-card border-none", !t.active && "opacity-70")} data-testid={`rule-${t.title}`}>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold break-words flex items-center gap-2"><Repeat className="h-4 w-4 text-primary shrink-0" />{t.title}</p>
                  <p className="text-xs text-muted-foreground">{labelOf(t)}</p>
                </div>
                <Badge variant="outline" className={cn("shrink-0", t.active ? "border-green-300 dark:border-green-500/40 text-green-700 dark:text-green-300" : "border-border text-foreground/80")}>{t.active ? "Active" : "Paused"}</Badge>
              </div>
              <div className="text-sm space-y-0.5">
                <p>{when(t)} · due {t.dueTime ? `${t.dueTime} India time` : "end of day"}</p>
                <p className="text-muted-foreground break-words">For: {who(t)}</p>
              </div>
              {t.description && <p className="text-xs text-muted-foreground whitespace-pre-line line-clamp-3">{t.description}</p>}
              <div className="flex gap-2">
                <Button variant="outline" className="h-10 flex-1 gap-1" disabled={toggle.isPending} onClick={() => toggle.mutate({ id: t.id, active: !t.active })}>
                  {t.active ? <><Pause className="h-4 w-4" />Pause</> : <><Play className="h-4 w-4" />Resume</>}
                </Button>
                {!(isFounder || perms.manageAllRepeating(user as any) || (t as any).createdBy === (user as any)?.id) ? null : confirming === t.id ? (
                  <Button variant="destructive" className="h-10 flex-1" onClick={() => { remove.mutate(t.id); setConfirming(null); }} data-testid={`confirm-delete-${t.title}`}>Delete permanently (also its open copies)</Button>
                ) : (
                  <Button variant="outline" className="h-10 w-12 text-destructive" aria-label={`Delete ${t.title} permanently`} title="Delete permanently" onClick={() => setConfirming(t.id)}><Trash2 className="h-4 w-4" /></Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

// Old link (/recurring): repeating tasks now live on the Global Board
export default function RecurringTasks() {
  const [, setLocation] = useLocation();
  useEffect(() => { setLocation("/global-kanban?view=repeating", { replace: true }); }, [setLocation]);
  return null;
}
