import { useLocation } from "wouter";
import { CheckCircle2, ClipboardList, IndianRupee } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { useMySales, useSalesSummary } from "@/lib/salesQueries";
import { perms } from "@shared/roles";
import { istDate } from "@shared/istDate";
import { sumRows, mergeTeam } from "@shared/sales";

const rupees = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;

/** For someone in the Sales team: did I file today's numbers, and what have I sold this month? Shown under "My day". */
export function SalesToday() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const today = istDate();
  const monthStart = today.slice(0, 8) + "01";
  const { data } = useMySales(monthStart, today, (user as any)?.team === "Sales");
  // A card must never take the dashboard down: anything unexpected simply hides it
  if (!data || !Array.isArray(data.reports) || !Array.isArray(data.pending)) return null;

  const mine = data.reports;
  const todays = sumRows(mine.filter((r) => r.reportDate === today));
  const month = sumRows(mine);
  const toFile = data.pending; // my daily reports with no numbers yet (newest first)
  const todaysPending = toFile.filter((p) => p.occurrenceDate === today);
  const older = toFile.filter((p) => p.occurrenceDate !== today);

  return (
    <Card className="macos-card border-none" data-testid="sales-today">
      <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><IndianRupee className="h-4 w-4 text-primary" />My sales</CardTitle></CardHeader>
      <CardContent className="space-y-3 p-3 pt-0 sm:p-6 sm:pt-0">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border bg-white/60 dark:bg-white/[0.05] p-3">
            <p className="text-xs text-muted-foreground">Today</p>
            <p className="text-2xl font-bold tabular-nums text-green-600 dark:text-green-300" data-testid="sales-today-value">{rupees(todays.orderValue)}</p>
            <p className="text-xs text-muted-foreground">{todays.orders} orders · {todays.calls} calls</p>
          </div>
          <div className="rounded-xl border bg-white/60 dark:bg-white/[0.05] p-3">
            <p className="text-xs text-muted-foreground">This month</p>
            <p className="text-2xl font-bold tabular-nums" data-testid="sales-month-value">{rupees(month.orderValue)}</p>
            <p className="text-xs text-muted-foreground">{month.orders} orders · {new Set(mine.map((r) => r.reportDate)).size} days reported</p>
          </div>
        </div>
        {todaysPending.length === 0 && todays.reports > 0 && (
          <p className="text-sm text-green-700 dark:text-green-300 flex items-center gap-2" data-testid="sales-filed"><CheckCircle2 className="h-4 w-4" />Today's numbers are filed. Thank you.</p>
        )}
        {[...todaysPending, ...older.slice(0, 2)].map((p) => (
          <Button key={p.storyId} variant={p.occurrenceDate === today ? "default" : "outline"} className="w-full justify-start gap-2 h-11" onClick={() => setLocation(`/global-kanban?story=${p.storyId}`)} data-testid="sales-fill">
            <ClipboardList className="h-4 w-4 shrink-0" />
            <span className="truncate">{p.occurrenceDate === today ? "Fill today's numbers" : `Numbers missing for ${p.occurrenceDate}`} · {p.title}</span>
          </Button>
        ))}
      </CardContent>
    </Card>
  );
}

/** For managers: how sales are going today and this month, with a way into the Sales page. */
export function SalesGlance() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const allowed = perms.viewSales(user as any);
  const today = istDate();
  const day = useSalesSummary(today, today, allowed);
  const month = useSalesSummary(today.slice(0, 8) + "01", today, allowed);
  if (!allowed || !Array.isArray(day.data?.reports) || !Array.isArray(month.data?.reports) || !Array.isArray(day.data?.people)) return null;
  // The lead's report is the team's score (not added on top of the members')
  const t = sumRows(mergeTeam(day.data!.reports, day.data!.leadIds ?? []).team), m = sumRows(mergeTeam(month.data!.reports, month.data!.leadIds ?? []).team);
  const filed = new Set(day.data!.reports.map((r) => r.userId)).size;
  return (
    <button type="button" onClick={() => setLocation("/sales")} className="w-full text-left rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="sales-glance">
      <Card className="macos-card border-none transition-shadow hover:shadow-md">
        <CardContent className="p-3 sm:p-4 grid grid-cols-3 gap-2 items-center">
          <div><p className="text-[11px] uppercase tracking-wide text-muted-foreground">Sales today</p><p className="text-lg sm:text-2xl font-bold tabular-nums text-green-600 dark:text-green-300">{rupees(t.orderValue)}</p></div>
          <div><p className="text-[11px] uppercase tracking-wide text-muted-foreground">This month</p><p className="text-lg sm:text-2xl font-bold tabular-nums">{rupees(m.orderValue)}</p></div>
          <div><p className="text-[11px] uppercase tracking-wide text-muted-foreground">Filed today</p><p className="text-lg sm:text-2xl font-bold tabular-nums">{filed}<span className="text-sm font-normal text-muted-foreground">/{day.data!.people.length}</span></p></div>
        </CardContent>
      </Card>
    </button>
  );
}
