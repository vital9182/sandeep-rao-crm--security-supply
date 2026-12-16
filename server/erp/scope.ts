// What a person may see beyond their screens: a Branch Manager or Field Officer works inside their own branch,
// and only payroll and compliance people receive bank and identity numbers.
import { sql } from "./db.js";

type User = { id: string; isAdmin: boolean; access: string[]; employeeId: string | null };
export type Scope = { branches: Set<string>; sites: Set<string>; people: Set<string>; customers: Set<string> } | null;

const BRANCH_BOUND = ["Branch Manager", "Field Officer"];
const cache = new Map<string, { at: number; scope: Scope }>();

/** The branches a branch-bound person covers: their own and those of everyone who reports to them. Null means no limit. */
export async function scopeOf(user: User): Promise<Scope> {
  if (user.isAdmin || !user.employeeId) return null;
  const hit = cache.get(user.id);
  if (hit && Date.now() - hit.at < 30_000) return hit.scope;
  const rows = await sql`select id, collection, data->>'branch' as branch, data->>'reportsTo' as boss, data->>'designation' as designation, data->>'customerId' as customer
    from erp_records where collection in ('employees', 'sites')`;
  const people = rows.filter((r) => r.collection === "employees");
  const me = people.find((p) => p.id === user.employeeId);
  let scope: Scope = null;
  if (me && BRANCH_BOUND.includes(me.designation)) {
    const byBoss = new Map<string, any[]>();
    for (const p of people) if (p.boss) byBoss.set(p.boss, [...(byBoss.get(p.boss) ?? []), p]);
    const branches = new Set<string>([me.branch]), queue = [me.id as string], seen = new Set<string>(queue);
    while (queue.length) for (const p of byBoss.get(queue.pop()!) ?? []) if (!seen.has(p.id)) { seen.add(p.id); queue.push(p.id); branches.add(p.branch); }
    const sites = rows.filter((r) => r.collection === "sites" && branches.has(r.branch));
    scope = {
      branches, sites: new Set(sites.map((s) => s.id)), customers: new Set(sites.map((s) => s.customer)),
      people: new Set(people.filter((p) => branches.has(p.branch)).map((p) => p.id)),
    };
  }
  cache.set(user.id, { at: Date.now(), scope });
  return scope;
}

export function inScope(scope: Scope, collection: string, data: any, id?: string): boolean {
  if (!scope) return true;
  if (collection === "employees") return data.branch ? scope.branches.has(data.branch) : true;
  if (collection === "sites") return scope.branches.has(data.branch);
  if (collection === "customers") return !id || scope.customers.has(id);
  if (data.siteId) return scope.sites.has(data.siteId);
  if (data.employeeId) return scope.people.has(data.employeeId);
  if (data.customerId) return scope.customers.has(data.customerId);
  return true;
}

const PRIVATE = ["bankName", "account", "ifsc", "aadhaar", "pan", "uan", "esicNo", "idProofs", "family"];
const NEEDS_PRIVATE = ["payroll.employees", "payroll.salary", "payroll.bankFile", "payroll.settlement", "payroll.reports", "compliance.challans", "compliance.registers"];

export function redact(user: User, collection: string, record: Record<string, any>) {
  if (collection !== "employees" || user.isAdmin || NEEDS_PRIVATE.some((k) => user.access.includes(k))) return record;
  return Object.fromEntries(Object.entries(record).filter(([k]) => !PRIVATE.includes(k)));
}
