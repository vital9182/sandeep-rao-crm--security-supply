// Ties the forecast to the screens where something can be done about it: what is coming, and one click to act.
import { useLocation } from "wouter";
import { ArrowRight } from "lucide-react";
import { daysUntil, Me, useData } from "../lib";
import { ageing, ageingTotals, BUSINESS_COLLECTIONS, coverage, economics } from "../analytics";
import { lastBilledMonth, outlook } from "../forecast";
import { Card } from "../ui";
import { short, useLater } from "./insights";

export function NextSteps({ me }: { me: Me }) {
  const [, go] = useLocation();
  const { data, loading } = useData(["bills", "receipts", "creditNotes", ...BUSINESS_COLLECTIONS]);
  const can = (k: string) => me.access.includes(k);
  const rows = useLater(() => {
    if (loading) return null;
    const last = lastBilledMonth(data), eco = economics(data, last);
    const active = data.employees.filter((e) => e.status !== "Left");
    const office = active.filter((e) => !data.sites.find((s) => s.id === e.siteId)?.customerId).length;
    const people = eco.rows.reduce((a, r) => a + r.people, 0) + office;
    const o = outlook(data, people ? (eco.rows.reduce((a, r) => a + r.cost, 0) + eco.overhead) / people : 0, 3);
    const cover = coverage(data), gap = cover.reduce((a, r) => a + (r.status !== "Covered" ? r.gap : 0), 0);
    const growth = Math.max(0, (o.future[2]?.headcount ?? active.length) - active.length);
    const overdue = ageingTotals(ageing(data)).overdue;
    const police = active.filter((e) => e.policeValidTill && daysUntil(e.policeValidTill) <= 30).length;
    const contracts = data.contracts.filter((c) => c.endDate && daysUntil(c.endDate) <= 60).length;
    const losing = eco.rows.filter((r) => r.band === "Loss" || r.band === "Thin").length;
    return [
      { key: "billing.forecast", show: o.future.length, title: `About ${short(o.future.reduce((a, f) => a + f.billed, 0))} billing in the next 3 months`, text: `About ${short(o.future.reduce((a, f) => a + f.cash, 0))} cash expected. Test price, hiring and wage plans.`, action: "See forecast" },
      { key: "billing.collections", show: overdue > 0, title: `${short(overdue)} is overdue`, text: "Collecting it is the quickest way to improve next month's cash.", action: "Collect" },
      { key: "operations.coverage", show: gap > 0, title: `${gap} people short on duty today`, text: "Send relievers before the client notices.", action: "Fill gaps" },
      { key: "recruitment.candidates", show: gap + growth > 0, title: `Plan to hire about ${gap + growth} people`, text: `${gap} for today's gaps and ${growth} for the headcount trend.`, action: "Candidates" },
      { key: "compliance.expiry", show: police > 0, title: `${police} police verification(s) expired or due in 30 days`, text: "Guards without a valid check are a risk at audits.", action: "Renew" },
      { key: "customers.renewals", show: contracts > 0, title: `${contracts} contract(s) ending within 60 days`, text: "Renew at better rates before the forecast loses them.", action: "Renewals" },
      { key: "billing.profit", show: losing > 0, title: `${losing} site(s) lose money or earn very little`, text: "Re-price these at renewal to lift the margin.", action: "Profitability" },
    ];
  }, [data, loading]);

  const visible = (rows ?? []).filter((r) => r.show && can(r.key));
  if (!visible.length) return null;
  return (
    <Card className="p-4">
      <h2 className="font-semibold">What is coming, and what to do</h2>
      <p className="mb-2 text-xs text-muted-foreground">Worked out from the trend of past months and today's records. Each line opens the screen where you act.</p>
      <ul className="divide-y">
        {visible.map((r) => (
          <li key={r.key}>
            <button onClick={() => go(`/${r.key.replace(".", "/")}`)} className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-sm hover:text-primary">
              <span className="min-w-0"><span className="block font-medium">{r.title}</span><span className="block text-xs text-muted-foreground">{r.text}</span></span>
              <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary">{r.action} <ArrowRight className="h-3 w-3" /></span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
