import { useMemo } from "react";
import { useLocation } from "wouter";
import { Headset } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { serverNow } from "@/lib/serverTime";
import { useDeskActivity, useDeskLeads } from "@/lib/deskQueries";
import { istDate } from "@shared/istDate";
import { isClosed, queueRank, RANK } from "@shared/leadDesk";

/** For someone who uses the Lead Desk: what is waiting for them and how much they have done today. Shown under "My day". */
export function DeskToday() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const today = istDate(serverNow());
  const { data: leads } = useDeskLeads(true);
  const { data: acts } = useDeskActivity(today, today, true);
  const s = useMemo(() => {
    if (!Array.isArray(leads)) return null;
    const mine = leads.filter((l) => l.ownerId === user?.id && !isClosed(l.status));
    const now = serverNow();
    return {
      overdue: mine.filter((l) => [RANK.DEMO_RESULT, RANK.OVERDUE].includes(queueRank(l, now) as any)).length,
      today: mine.filter((l) => [RANK.DEMO_TODAY, RANK.LATER_TODAY].includes(queueRank(l, now) as any)).length,
      never: mine.filter((l) => queueRank(l, now) === RANK.NEVER).length,
      touches: (Array.isArray(acts) ? acts : []).filter((a) => a.userId === user?.id).length,
      total: mine.length,
    };
  }, [leads, acts, user?.id]);
  if (!s || (s.total === 0 && s.touches === 0)) return null;
  const waiting = s.overdue + s.today + s.never;
  return (
    <Card className="macos-card border-none" data-testid="desk-today">
      <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><Headset className="h-4 w-4 text-primary" />My calling list</CardTitle></CardHeader>
      <CardContent className="space-y-3 p-3 pt-0 sm:p-6 sm:pt-0">
        <div className="grid grid-cols-4 gap-2 text-center">
          {([["Overdue", s.overdue, s.overdue ? "text-red-600 dark:text-red-300" : ""], ["Due today", s.today, ""], ["Never called", s.never, s.never ? "text-amber-600 dark:text-amber-300" : ""], ["Done today", s.touches, "text-green-600 dark:text-green-300"]] as const).map(([l, v, tone]) => (
            <div key={l} className="rounded-xl border bg-white/60 dark:bg-white/[0.05] py-2"><p className={`text-xl font-bold tabular-nums ${tone}`}>{v}</p><p className="text-[11px] text-muted-foreground leading-tight">{l}</p></div>
          ))}
        </div>
        <Button className="w-full h-11 gap-2" onClick={() => setLocation("/desk")} data-testid="desk-open">{waiting ? `Start calling · ${waiting} waiting` : "Open the Lead Desk"}</Button>
      </CardContent>
    </Card>
  );
}
