import { useState } from "react";
import { CalendarClock, CalendarX, Pause, Pencil, Play, Repeat, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useRecurringTasks, useToggleRecurringTask, useDeleteRecurringTask, useUpdateRecurringTask, useMakeOneTime } from "@/lib/serviceQueries";
import { repeatLabel, ruleWeekdays } from "@shared/schedule";
import { perms } from "@shared/roles";
import { useAuth } from "@/lib/auth";

const DAYS = [{ n: 1, l: "Mon" }, { n: 2, l: "Tue" }, { n: 3, l: "Wed" }, { n: 4, l: "Thu" }, { n: 5, l: "Fri" }, { n: 6, l: "Sat" }, { n: 0, l: "Sun" }];
const sel = "h-11 w-full rounded-lg border border-border bg-background px-3 text-base sm:text-sm";

/** Change how a repeating task repeats (and its title, details, priority). Applies to the copies still to come; this copy stays as it is. */
function EditRepeat({ rule, storyId, onChanged, open, onOpenChange }: { rule: any; storyId?: string; onChanged?: () => void; open: boolean; onOpenChange: (o: boolean) => void }) {
  const update = useUpdateRecurringTask();
  const oneTime = useMakeOneTime();
  const [title, setTitle] = useState(rule.title as string);
  const [description, setDescription] = useState((rule.description || "") as string);
  const [priority, setPriority] = useState((rule.priority || "Medium") as string);
  const [repeat, setRepeat] = useState(rule.repeat as string);
  const [days, setDays] = useState<number[]>(ruleWeekdays(rule));
  const [monthDay, setMonthDay] = useState(String(rule.monthDay ?? 1));
  const [dueTime, setDueTime] = useState((rule.dueTime || "") as string);
  const [endDate, setEndDate] = useState((rule.endDate || "") as string);
  const [error, setError] = useState("");

  const save = () => {
    if (repeat === "once") {
      if (!storyId) return setError("Open the task itself to make it one-time.");
      return oneTime.mutate({ id: rule.id, storyId }, { onSuccess: () => { onOpenChange(false); onChanged?.(); } });
    }
    if (!title.trim()) return setError("Give the task a title.");
    if (repeat === "weekly" && days.length === 0) return setError("Pick at least one day.");
    if (repeat === "monthly" && !(Number(monthDay) >= 1 && Number(monthDay) <= 31)) return setError("Pick the day of the month (1 to 31).");
    setError("");
    const sorted = [...days].sort();
    update.mutate({ id: rule.id, data: {
      clientId: rule.clientId ?? null, leadId: rule.leadId ?? null, title: title.trim(), description: description.trim(), priority, repeat,
      weekday: repeat === "weekly" ? sorted[0] : null, weekdays: repeat === "weekly" ? sorted : null, monthDay: repeat === "monthly" ? Number(monthDay) : null,
      dueTime: dueTime || null, endDate: endDate || null, active: rule.active, assigneeIds: rule.assigneeIds ?? [], team: rule.team ?? null, excludeIds: rule.excludeIds ?? [],
    } }, { onSuccess: () => onOpenChange(false) });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="macos-panel w-[calc(100vw-1.5rem)] max-w-lg max-h-[92dvh] overflow-y-auto p-4 sm:p-6" data-testid="repeat-edit-dialog">
        <DialogHeader className="text-left"><DialogTitle>Edit repeat</DialogTitle><DialogDescription>Changes apply to the copies that come next. Copies already on the board stay as they are.</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5"><Label htmlFor="rp-title">Title</Label><Input id="rp-title" value={title} onChange={(e) => setTitle(e.target.value)} className="h-11 text-base sm:text-sm" data-testid="repeat-edit-title" /></div>
          <div className="space-y-1.5"><Label htmlFor="rp-desc">Details</Label><Textarea id="rp-desc" value={description} onChange={(e) => setDescription(e.target.value)} className="min-h-[80px] text-base sm:text-sm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="rp-pri">Priority</Label><select id="rp-pri" className={sel} value={priority} onChange={(e) => setPriority(e.target.value)}><option>Low</option><option>Medium</option><option>High</option></select></div>
            <div className="space-y-1.5"><Label htmlFor="rp-rep">Repeats</Label><select id="rp-rep" className={sel} value={repeat} onChange={(e) => setRepeat(e.target.value)} data-testid="repeat-edit-kind"><option value="once">Does not repeat (one-time task)</option><option value="daily">Every working day</option><option value="weekly">On chosen days</option><option value="monthly">Every month</option></select></div>
          </div>
          {repeat === "once" && <p className="rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm" data-testid="repeat-edit-once-note">This task stays on your board as an ordinary one-time task. The repeat stops and the other unfinished copies are removed. Finished copies stay in history.</p>}
          {repeat === "weekly" && (
            <div className="space-y-1.5"><Label>Which days</Label>
              <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Days of the week" data-testid="repeat-edit-days">
                {DAYS.map((d) => { const on = days.includes(d.n); return <button key={d.n} type="button" aria-pressed={on} onClick={() => setDays((v) => (on ? v.filter((x) => x !== d.n) : [...v, d.n]))} className={cn("min-h-[44px] rounded-lg border text-xs font-medium", on ? "bg-primary text-primary-foreground border-primary" : "bg-background")}>{d.l}</button>; })}
              </div>
            </div>
          )}
          {repeat === "monthly" && <div className="space-y-1.5"><Label htmlFor="rp-md">Day of the month</Label><Input id="rp-md" type="number" min={1} max={31} value={monthDay} onChange={(e) => setMonthDay(e.target.value)} className="h-11 text-base sm:text-sm" /></div>}
          <div className={cn("grid grid-cols-2 gap-3", repeat === "once" && "hidden")}>
            <div className="space-y-1.5"><Label htmlFor="rp-due">Due time (India)</Label><Input id="rp-due" type="time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} className="h-11 text-base sm:text-sm" /><p className="text-[11px] text-muted-foreground">Empty = end of day</p></div>
            <div className="space-y-1.5"><Label htmlFor="rp-end">Stops on</Label><Input id="rp-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-11 text-base sm:text-sm" /><p className="text-[11px] text-muted-foreground">Empty = never</p></div>
          </div>
          {error && <p className="text-sm text-destructive" role="alert" data-testid="repeat-edit-error">{error}</p>}
          <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end pt-1">
            <Button type="button" variant="outline" className="min-h-[44px]" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="button" className="min-h-[44px]" disabled={update.isPending || oneTime.isPending} onClick={save} data-testid="repeat-edit-save">{repeat === "once" ? "Make one-time" : "Save repeat"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type Ask = null | "copy" | "good";

/**
 * Shown in a story that came from a repeating task: how often it repeats and everything you can do about it.
 * Anyone with the story can delete just this copy; whoever set the task up (or a founder / the chief of staff) can also
 * pause it, change how it repeats (or make it one-time), or delete it permanently.
 */
export function RepeatControls({ ruleId, storyId, setBy, onDeleteCopy, onChanged, copyLabel }: { ruleId: string; storyId?: string; setBy?: string; onDeleteCopy?: () => void; onChanged?: () => void; copyLabel?: string }) {
  const { data: rules = [], isLoading } = useRecurringTasks(true);
  const toggle = useToggleRecurringTask();
  const remove = useDeleteRecurringTask();
  const [ask, setAsk] = useState<Ask>(null);
  const [editing, setEditing] = useState(false);
  const me = useAuth().user;
  const rule = rules.find((r) => r.id === ruleId);
  const canManage = !!rule && (perms.manageAllRepeating(me) || (rule as any).createdBy === me?.id);
  const box = "rounded-lg border p-3 space-y-2";
  const act = "min-h-[44px] w-full justify-center gap-1.5 px-2 text-sm min-w-0";

  return (
    <div data-testid="repeat-controls" className="min-w-0">
      <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Repeats</h4>
      {isLoading ? null : !rule ? (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground flex items-start gap-2">
            <Repeat className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <span>{perms.manageAllRepeating(me) || setBy === `${me?.firstName || ""} ${me?.lastName || ""}`.trim()
              ? "This repeating task was deleted, so no more copies will come. This copy stays as history."
              : `Repeating task set up by ${setBy || "someone else"}. Only they (or a founder) can change it.`}</span>
          </p>
          {onDeleteCopy && <Button variant="outline" className={cn(act, "text-destructive border-destructive/40")} onClick={() => setAsk(ask === "copy" ? null : "copy")} data-testid="repeat-delete-copy"><CalendarX className="h-4 w-4 shrink-0" />Delete this copy</Button>}
          {ask === "copy" && onDeleteCopy && (
            <div className={cn(box, "border-destructive/40 bg-destructive/5")}><p className="text-sm">Delete this copy{copyLabel ? ` (${copyLabel})` : ""}?</p>
              <div className="grid grid-cols-2 gap-2"><Button variant="outline" className="min-h-[44px]" onClick={() => setAsk(null)}>Keep it</Button><Button variant="destructive" className="min-h-[44px]" onClick={onDeleteCopy} data-testid="repeat-delete-copy-confirm">Delete</Button></div></div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm flex items-start gap-2 min-w-0"><Repeat className="h-4 w-4 text-primary shrink-0 mt-0.5" /><span className="break-words">{repeatLabel(rule as any)}</span></p>
            <Badge variant="outline" className={cn("shrink-0", rule.active ? "border-green-300 dark:border-green-500/40 text-green-700 dark:text-green-300" : "text-foreground/80")}>{rule.active ? "Active" : "Paused"}</Badge>
          </div>

          {canManage && (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className={act} disabled={toggle.isPending} onClick={() => toggle.mutate({ id: rule.id, active: !rule.active })} data-testid="repeat-toggle">
                {rule.active ? <><Pause className="h-4 w-4 shrink-0" />Pause</> : <><Play className="h-4 w-4 shrink-0" />Resume</>}
              </Button>
              <Button variant="outline" className={act} onClick={() => setEditing(true)} data-testid="repeat-edit"><Pencil className="h-4 w-4 shrink-0" />Edit repeat</Button>
            </div>
          )}

          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Remove</p>
            {onDeleteCopy && <Button variant="outline" className={cn(act, "justify-start text-left")} onClick={() => setAsk(ask === "copy" ? null : "copy")} data-testid="repeat-delete-copy"><CalendarX className="h-4 w-4 shrink-0" /><span className="min-w-0 break-words">Delete this copy only{copyLabel ? ` (${copyLabel})` : ""}</span></Button>}
            {canManage && <Button variant="outline" className={cn(act, "justify-start text-left text-destructive border-destructive/40")} onClick={() => setAsk(ask === "good" ? null : "good")} data-testid="repeat-delete"><Trash2 className="h-4 w-4 shrink-0" /><span className="min-w-0 break-words">Delete permanently</span></Button>}
          </div>

          {ask === "copy" && onDeleteCopy && (
            <div className={cn(box, "border-amber-400/60 bg-amber-50/60 dark:bg-amber-500/10")} data-testid="repeat-copy-confirm-box">
              <p className="text-sm">Delete just this copy{copyLabel ? ` (${copyLabel})` : ""}? The task keeps repeating and the next copy still comes on its day.</p>
              <div className="grid grid-cols-2 gap-2"><Button variant="outline" className="min-h-[44px]" onClick={() => setAsk(null)}>Keep it</Button><Button className="min-h-[44px] bg-amber-600 text-white hover:bg-amber-700" onClick={onDeleteCopy} data-testid="repeat-delete-copy-confirm">Delete this copy</Button></div>
            </div>
          )}
          {ask === "good" && (
            <div className={cn(box, "border-destructive/40 bg-destructive/5")} data-testid="repeat-delete-confirm-box">
              <p className="text-sm">Delete "{rule.title}" permanently? It stops for everyone, and its unfinished copies are removed. Finished copies stay in history. This can't be undone.</p>
              <div className="grid grid-cols-2 gap-2"><Button variant="outline" className="min-h-[44px]" onClick={() => setAsk(null)}>Keep it</Button><Button variant="destructive" className="min-h-[44px]" disabled={remove.isPending} onClick={() => { remove.mutate(rule.id, { onSuccess: () => onChanged?.() }); setAsk(null); }} data-testid="repeat-stop-confirm">Delete permanently</Button></div>
            </div>
          )}
          <p className="text-xs text-muted-foreground">{rule.active ? "A new copy comes each time it repeats. Pause = stop for now (Resume later). To make it a one-time task, use Edit repeat." : "Paused: no new copies until resumed."}</p>
          {editing && <EditRepeat rule={rule} storyId={storyId} onChanged={onChanged} open={editing} onOpenChange={setEditing} />}
        </div>
      )}
    </div>
  );
}
