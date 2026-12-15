import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { useAttendance, useMarkAttendance } from "@/lib/attendanceQueries";
import { istDate } from "@shared/istDate";
import { dayCounts, type AttRow, type AttStatus } from "@shared/attendance";

const pad = (n: number) => String(n).padStart(2, "0");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SECTIONS: { status: AttStatus; title: string; tone: string }[] = [
  { status: "absent", title: "Absent: did not update", tone: "text-red-600 dark:text-red-300" },
  { status: "pending", title: "Not updated yet", tone: "text-amber-600 dark:text-amber-300" },
  { status: "present", title: "Present: updated", tone: "text-emerald-600 dark:text-emerald-300" },
];

/**
 * Month calendar of who updated their daily stories. A day shows how many were present / absent; tapping a day lists the people,
 * with who did not update. Absent and present can be set by hand (and taken off again) by the team lead, founders and the Chief of Staff.
 */
export function AttendanceCalendar({ mineOnly = false, myId }: { mineOnly?: boolean; myId?: string }) {
  const { toast } = useToast();
  const today = istDate();
  const [ym, setYm] = useState(today.slice(0, 7));
  const [picked, setPicked] = useState<string | null>(null);
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  const from = `${ym}-01`, to = `${ym}-${pad(last)}`;
  const { data, isLoading, isError } = useAttendance(from, to);
  const mark = useMarkAttendance();

  const rows = useMemo(() => (data?.rows ?? []).filter((r) => !mineOnly || r.userId === myId), [data, mineOnly, myId]);
  const counts = useMemo(() => dayCounts(rows), [rows]);
  const canMark = new Set(data?.canMarkIds ?? []);
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Monday first
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: last }, (_, i) => `${ym}-${pad(i + 1)}`)];
  const shift = (d: number) => { const t = new Date(y, m - 1 + d, 1); setYm(`${t.getFullYear()}-${pad(t.getMonth() + 1)}`); setPicked(null); };
  const dayRows = picked ? rows.filter((r) => r.date === picked) : [];
  const setMark = (r: AttRow, next: "absent" | "present" | null) =>
    mark.mutate({ userId: r.userId, date: r.date, mark: next }, { onError: (e: Error) => toast({ title: "Could not save", description: e.message, variant: "destructive" }) });

  return (
    <Card data-testid="attendance-card">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">{mineOnly ? "My attendance" : "Present / absent"}</CardTitle>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="h-9 w-9" aria-label="Previous month" onClick={() => shift(-1)} data-testid="att-prev"><ChevronLeft className="h-4 w-4" /></Button>
            <span className="min-w-[8.5rem] text-center text-sm font-medium" data-testid="att-month">{MONTHS[m - 1]} {y}</span>
            <Button variant="ghost" size="icon" className="h-9 w-9" aria-label="Next month" onClick={() => shift(1)} disabled={ym >= today.slice(0, 7)} data-testid="att-next"><ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">A person is present on a day when they update a daily story (move it on, comment, or file numbers), even if later. If nothing is updated by the end of the day they are absent. Tap a day to see who.</p>
      </CardHeader>
      <CardContent>
        {isLoading ? <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
          : isError ? <p className="text-sm text-red-600">Could not load attendance.</p> : (
          <>
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted-foreground mb-1">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d}>{d}</div>)}</div>
            <div className="grid grid-cols-7 gap-1" data-testid="att-grid">
              {cells.map((d, i) => {
                if (!d) return <div key={`b${i}`} />;
                const c = counts.get(d);
                return (
                  <button key={d} type="button" onClick={() => setPicked(picked === d ? null : d)} data-testid={`att-day-${d}`} aria-pressed={picked === d}
                    className={cn("min-h-[3.25rem] rounded-md border p-1 text-left text-[11px] leading-tight transition-colors", picked === d ? "border-primary bg-primary/10" : "border-border/60 hover:bg-muted/40", d === today && "ring-1 ring-primary/50", d > today && "opacity-40")}>
                    <div className="font-medium text-xs">{+d.slice(8)}</div>
                    {c ? (
                      <div className="mt-0.5 flex flex-wrap gap-x-1.5">
                        {c.present > 0 && <span className="text-emerald-600 dark:text-emerald-300" data-testid={`att-present-${d}`}>✓{c.present}</span>}
                        {c.absent > 0 && <span className="font-semibold text-red-600 dark:text-red-300" data-testid={`att-absent-${d}`}>✗{c.absent}</span>}
                        {c.pending > 0 && <span className="text-amber-600 dark:text-amber-300">…{c.pending}</span>}
                      </div>
                    ) : null}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
              <span><b className="text-emerald-600">✓</b> present</span><span><b className="text-red-600">✗</b> absent</span><span><b className="text-amber-600">…</b> not updated yet today</span>
            </div>
            {picked && (
              <div className="mt-4 space-y-3" data-testid="att-detail">
                <h4 className="text-sm font-semibold">{new Date(picked + "T12:00:00").toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</h4>
                {dayRows.length === 0 && <p className="text-sm text-muted-foreground">No daily stories were due on this day.</p>}
                {SECTIONS.map((s) => {
                  const list = dayRows.filter((r) => r.status === s.status);
                  if (!list.length) return null;
                  return (
                    <div key={s.status} data-testid={`att-section-${s.status}`}>
                      <p className={cn("text-xs font-semibold mb-1", s.tone)}>{s.title} ({list.length})</p>
                      <ul className="space-y-1">
                        {list.map((r) => (
                          <li key={r.userId} className="flex flex-wrap items-center gap-2 rounded-md border border-border/60 px-2.5 py-1.5 text-sm" data-testid={`att-person-${r.userId}`}>
                            <span className="font-medium">{r.userName}</span>
                            {r.team && <span className="text-xs text-muted-foreground">{r.team}</span>}
                            <span className="text-xs text-muted-foreground">{r.stories ? `${r.updated} of ${r.stories} daily ${r.stories === 1 ? "story" : "stories"} updated` : "no daily story"}</span>
                            {r.mark && <span className="rounded bg-muted px-1.5 py-0.5 text-[11px]" data-testid={`att-manual-${r.userId}`}>marked {r.mark} by hand{r.markedByName ? ` · ${r.markedByName}` : ""}</span>}
                            {canMark.has(r.userId) && (
                              <span className="ml-auto flex gap-1">
                                {r.mark ? (
                                  <Button size="sm" variant="outline" className="h-8" disabled={mark.isPending} onClick={() => setMark(r, null)} data-testid={`att-clear-${r.userId}`}>Remove mark</Button>
                                ) : r.status === "present" ? (
                                  <Button size="sm" variant="outline" className="h-8" disabled={mark.isPending} onClick={() => setMark(r, "absent")} data-testid={`att-absent-btn-${r.userId}`}>Mark absent</Button>
                                ) : (
                                  <>
                                    {r.status === "pending" && <Button size="sm" variant="outline" className="h-8" disabled={mark.isPending} onClick={() => setMark(r, "absent")} data-testid={`att-absent-btn-${r.userId}`}>Mark absent</Button>}
                                    <Button size="sm" variant="outline" className="h-8" disabled={mark.isPending} onClick={() => setMark(r, "present")} data-testid={`att-present-btn-${r.userId}`}>Mark present</Button>
                                  </>
                                )}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** In a daily story: whether its owner counts as present or absent that day, with the hand mark for those who may set it. */
export function StoryAttendance({ userId, date }: { userId: string | null | undefined; date: string | null | undefined }) {
  const { toast } = useToast();
  const { data } = useAttendance(date || "1970-01-01", date || "1970-01-01");
  const mark = useMarkAttendance();
  if (!userId || !date || !data) return null;
  const r = (data.rows ?? []).find((x) => x.userId === userId && x.date === date);
  if (!r) return null;
  const can = (data.canMarkIds ?? []).includes(userId);
  const label = r.status === "present" ? "Present" : r.status === "absent" ? "Absent" : "Not updated yet";
  const tone = r.status === "present" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : r.status === "absent" ? "bg-red-500/15 text-red-700 dark:text-red-300" : "bg-amber-500/15 text-amber-700 dark:text-amber-300";
  const set = (next: "absent" | "present" | null) => mark.mutate({ userId, date, mark: next }, { onError: (e: Error) => toast({ title: "Could not save", description: e.message, variant: "destructive" }) });
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="story-attendance">
      <span className={cn("rounded-full px-2.5 py-1 font-medium", tone)} data-testid="story-attendance-status">{label}{r.mark ? " (marked by hand)" : ""}</span>
      {can && (r.mark
        ? <Button size="sm" variant="outline" className="h-8" disabled={mark.isPending} onClick={() => set(null)} data-testid="story-attendance-clear">Remove mark</Button>
        : r.status === "absent"
          ? <Button size="sm" variant="outline" className="h-8" disabled={mark.isPending} onClick={() => set("present")} data-testid="story-attendance-present">Mark present</Button>
          : <Button size="sm" variant="outline" className="h-8" disabled={mark.isPending} onClick={() => set("absent")} data-testid="story-attendance-absent">Mark absent</Button>)}
    </div>
  );
}
