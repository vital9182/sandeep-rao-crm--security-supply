import { Link, useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { FEATURES } from "@shared/erp/features";
import { MODULES, screenKey } from "@shared/erp/modules";
import { daysUntil, Me, monthOf, niceMonth, rupees, sum, useData } from "../lib";
import { Card, DataTable, Stat } from "../ui";
import { useInbox } from "./notifications";
import { useAsks } from "../work";
import { ICONS, visibleModules } from "../App";
import { pendingBills } from "../views/billing";
import { stockOf } from "../views/inventory";
import { BRANCHES } from "@shared/erp/modules";
import { BranchHome, CommandCentre, StaffHome } from "../views/insights";

export function Home({ me }: { me: Me }) {
  const [, go] = useLocation();
  const { data } = useData(["employees", "sites", "customers", "candidates", "contracts", "attendance", "billingSetups", "bills", "receipts", "items", "movements", "enquiries", "followups"]);
  const can = (key: string) => me.access.includes(key);
  const month = monthOf(-1);
  const inbox = useInbox(me);
  const { data: asks } = useAsks();
  const leaveLeft = asks?.balance.length ? sum(asks.balance, (b) => b.left) : null;
  const expiring = data.contracts.filter((c) => daysUntil(c.endDate) <= 60).length;
  const pendingCandidates = data.candidates.filter((c) => (c.status ?? "Pending") === "Pending").length;
  const pending = can("billing.pending") ? pendingBills(data, month).length : 0;
  const due = sum(data.bills, (b) => b.total) - sum(data.receipts, (r) => r.amount) + sum(data.customers, (c) => c.openingBalance);
  const low = data.items.filter((i) => sum([...BRANCHES], (b) => stockOf(data.movements, i.id, b)) < Number(i.reorderLevel)).length;
  const enquiries = data.enquiries.filter((e) => e.status === "New").length;

  const todo = [
    { show: can("recruitment.approvals") && pendingCandidates, text: `${pendingCandidates} candidate(s) waiting for approval`, href: "/recruitment/approvals" },
    { show: can("customers.renewals") && expiring, text: `${expiring} contract(s) expired or expiring within 60 days`, href: "/customers/renewals" },
    { show: can("billing.pending") && pending, text: `${pending} bill(s) not yet raised for ${niceMonth(month)}`, href: "/billing/pending" },
    { show: can("sales.enquiries") && enquiries, text: `${enquiries} new enquiry(ies) to follow up`, href: "/sales/enquiries" },
    { show: can("inventory.stock") && low, text: `${low} item(s) running low in stock`, href: "/inventory/stock" },
  ].filter((x) => x.show);
  const list = [...inbox, ...todo];
  const leader = can("billing.profit") && can("operations.coverage");
  const branchLead = !leader && can("operations.coverage");
  const staffOnly = visibleModules(me).every((m) => m.self);

  return (
    <div className="space-y-5">
      {staffOnly ? <StaffHome me={me} /> : (
        <div>
          <h1 className="text-2xl font-semibold">Hello, {me.name.split(" ")[0]}</h1>
          <p className="text-sm text-muted-foreground">{leader ? "Here is how the business stands today." : "Here is what needs your attention today."}</p>
        </div>
      )}
      {leader && <CommandCentre me={me} />}
      {branchLead && <BranchHome me={me} />}
      <div className={cn("grid gap-3 sm:grid-cols-2 lg:grid-cols-4", (leader || staffOnly) && "hidden")}>
        {can("payroll.employees") && <Stat label="Employees at work" value={data.employees.filter((e) => e.status === "Active").length} onClick={() => go("/payroll/employees")} />}
        {can("customers.customers") && <Stat label="Clients" value={data.customers.length} note={`${data.sites.length} sites`} onClick={() => go("/customers/customers")} />}
        {can("billing.outstanding") && <Stat label="Money to collect" value={rupees(due)} onClick={() => go("/billing/outstanding")} />}
        {can("recruitment.approvals") && <Stat label="New candidates" value={pendingCandidates} onClick={() => go("/recruitment/approvals")} />}
        {leaveLeft !== null && <Stat label="My leave left" value={`${leaveLeft} days`} onClick={() => go("/services/leave")} />}
      </div>
      {list.length > 0 && (
        <Card className="divide-y">
          {list.map((t) => <Link key={t.text} href={t.href} className="flex items-center justify-between p-3 text-sm hover:bg-muted/40"><span>{t.text}</span><span className="font-medium text-primary">Open →</span></Link>)}
        </Card>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visibleModules(me).map((m) => {
          const Icon = ICONS[m.icon];
          return (
            <Card key={m.key} className="p-4">
              <Link href={`/${m.key}`} className="mb-2 flex items-center gap-3 font-semibold"><span className="rounded-lg bg-primary/10 p-2 text-primary"><Icon className="h-5 w-5" /></span>{m.label}</Link>
              <div className="flex flex-wrap gap-1.5">
                {m.screens.map((s) => <Link key={s.key} href={`/${m.key}/${s.key}`} className="rounded-full border px-2.5 py-1 text-xs hover:border-primary hover:text-primary">{s.label}</Link>)}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

/** Every item of the client's feature list, with the screen that shows it. */
export function Features({ me }: { me: Me }) {
  const rows = FEATURES.map((feature, i) => {
    const module = MODULES.find((m) => m.screens.some((s) => s.features.includes(i + 1)));
    const screen = module?.screens.find((s) => s.features.includes(i + 1));
    return { id: String(i + 1), no: i + 1, feature, module: module?.label, screen: screen?.label, href: module && screen ? `/${module.key}/${screen.key}` : "", open: !!module && !!screen && me.access.includes(screenKey(module, screen)) };
  });
  return (
    <div className="space-y-4">
      <div><h1 className="text-2xl font-semibold">All features</h1><p className="text-sm text-muted-foreground">The full list of {FEATURES.length} features and where to find each one. Tasks, Employee Services and Learning are in addition to these, under My workspace.</p></div>
      <DataTable name="Feature list" rows={rows}
        columns={[{ label: "No.", value: (r) => r.no }, { label: "Feature", value: (r) => r.feature }, { label: "Module", value: (r) => r.module }, { label: "Screen", value: (r) => r.screen }]}
        actions={(r) => r.open && <Link href={r.href} className="text-sm font-medium text-primary">Open →</Link>} />
    </div>
  );
}
