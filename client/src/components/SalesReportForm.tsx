import { useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useStorySalesReport, useSaveSalesReport, useDeleteSalesReport, useStoryDeskNumbers } from "@/lib/salesQueries";
import { SALES_PRODUCTS, guessProduct } from "@shared/sales";
import { istDate } from "@shared/istDate";
import { formatDistanceToNow } from "date-fns";

type Field = { key: string; label: string; money?: boolean };
const FIELDS: Record<string, Field[]> = {
  razorveda: [
    { key: "calls", label: "Calls attempted" }, { key: "connected", label: "CD" }, { key: "followUps", label: "Follow-ups" },
    { key: "converted", label: "Converted" }, { key: "orders", label: "Orders" }, { key: "orderValue", label: "Order value (₹)", money: true }, { key: "targetValue", label: "Target (₹)", money: true },
  ],
  agentix: [
    { key: "calls", label: "Calls attempted" }, { key: "connected", label: "CD" }, { key: "followUps", label: "Follow-ups" },
    { key: "demosBooked", label: "Demos booked" }, { key: "demosDone", label: "Demos done" }, { key: "orders", label: "Deals closed" },
    { key: "orderValue", label: "Deal value (₹)", money: true }, { key: "targetValue", label: "Target (₹)", money: true },
  ],
};
const ALL_KEYS = ["calls", "connected", "followUps", "converted", "orders", "orderValue", "demosBooked", "demosDone", "targetValue"];

/**
 * The Sales team's daily numbers for one story (their daily report). These are the numbers that used to be typed
 * into a comment; here they are separate boxes, so the Sales dashboard can add them up.
 */
export function SalesReportForm({ storyId, storyTitle, occurrenceDate, canEdit }: { storyId: string; storyTitle: string; occurrenceDate?: string | null; canEdit: boolean }) {
  const { toast } = useToast();
  const { data: report, isLoading } = useStorySalesReport(storyId);
  const save = useSaveSalesReport(storyId);
  const remove = useDeleteSalesReport(storyId);
  const [product, setProduct] = useState<string>(guessProduct(storyTitle));
  const [date, setDate] = useState(occurrenceDate || istDate());
  const [vals, setVals] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  // Fill the boxes once per story (and again after a save), never while the person is typing
  const loaded = report ? `${report.id}:${(report as any).updatedAt}` : "none";
  useEffect(() => {
    const r: any = report;
    setProduct(r?.product || guessProduct(storyTitle));
    setDate(r?.reportDate || occurrenceDate || istDate());
    setVals(Object.fromEntries(ALL_KEYS.map((k) => [k, r?.[k] == null ? "" : String(Number(r[k]))])));
    setReason(r?.reason || "");
    setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storyId, loaded]);

  const fields = FIELDS[product] ?? FIELDS.razorveda;
  const { data: desk } = useStoryDeskNumbers(storyId);
  const fromDesk = (report as any)?.source === "desk";
  const useDesk = () => {
    if (!desk) return;
    setVals((v) => ({ ...v, calls: String(desk.calls), connected: String(desk.connected), followUps: String(desk.followUps), demosBooked: String(desk.demosBooked), demosDone: String(desk.demosDone), orders: String(desk.orders) }));
  };
  const submit = () => {
    setError("");
    save.mutate({ product, reportDate: date, ...Object.fromEntries(fields.map((f) => [f.key, vals[f.key] ?? ""])), reason }, {
      onSuccess: () => toast({ title: "Numbers saved" }),
      onError: (e: Error) => setError(e.message),
    });
  };

  if (isLoading) return <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>;

  return (
    <div className="space-y-4" data-testid="sales-form">
      <p className="text-sm text-muted-foreground">
        Fill in today's numbers and save. They go straight to the Sales dashboard, so you do not need to type them in a comment. The team lead's report is the team total: team members' reports must add up to it.
      </p>
      {fromDesk && (
        <p className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs" data-testid="sales-from-desk">
          Filled automatically from your Lead Desk work, and it updates as you log calls. Add the deal value, target and reason yourself. If you change a number by hand, it stops updating by itself.
        </p>
      )}
      {!fromDesk && canEdit && product === "agentix" && desk?.any && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-border/60 px-3 py-2 text-xs" data-testid="sales-desk-offer">
          <span className="flex-1 min-w-[12rem]">Lead Desk shows {desk.calls} calls, {desk.connected} connected, {desk.followUps} follow-ups, {desk.demosBooked} demos booked, {desk.demosDone} demos done, {desk.orders} won for this day.</span>
          <Button type="button" size="sm" variant="outline" onClick={useDesk} data-testid="sales-use-desk">Use Lead Desk numbers</Button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="sales-product" className="text-xs">Product</Label>
          <select id="sales-product" value={product} onChange={(e) => setProduct(e.target.value)} disabled={!canEdit} data-testid="sales-product"
            className="w-full h-10 rounded-md border border-input bg-white/60 dark:bg-white/[0.08] px-3 text-sm">
            {SALES_PRODUCTS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sales-date" className="text-xs">Numbers for</Label>
          <Input id="sales-date" type="date" value={date} max={istDate()} onChange={(e) => setDate(e.target.value)} disabled={!canEdit} className="h-10" data-testid="sales-date" />
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {fields.map((f) => (
          <div key={f.key} className="space-y-1.5">
            <Label htmlFor={`sales-${f.key}`} className="text-xs">{f.label}</Label>
            <Input id={`sales-${f.key}`} inputMode={f.money ? "decimal" : "numeric"} placeholder="0" value={vals[f.key] ?? ""} disabled={!canEdit}
              onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} className="h-10" data-testid={`sales-${f.key}`} />
          </div>
        ))}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sales-reason" className="text-xs">Reason, if the target was not achieved</Label>
        <Textarea id="sales-reason" value={reason} onChange={(e) => setReason(e.target.value)} disabled={!canEdit} rows={2} className="resize-none" data-testid="sales-reason" />
      </div>
      {error && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-300" data-testid="sales-error">{error}</p>}
      {canEdit && (
        <div className="flex items-center gap-2">
          <Button onClick={submit} disabled={save.isPending} className="flex-1 sm:flex-none" data-testid="sales-save">
            {save.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {report ? "Update numbers" : "Save numbers"}
          </Button>
          {report && (
            <Button variant="ghost" size="icon" aria-label="Remove these numbers" title="Remove these numbers" className="text-red-500" disabled={remove.isPending}
              onClick={() => { if (window.confirm("Remove these numbers? They will no longer count on the Sales dashboard.")) remove.mutate(); }} data-testid="sales-remove">
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      )}
      {report && (
        <p className="text-xs text-muted-foreground" data-testid="sales-filed">
          Filed for {report.reportDate} · saved {formatDistanceToNow(new Date((report as any).updatedAt), { addSuffix: true })}
        </p>
      )}
    </div>
  );
}
