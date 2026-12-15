// The organisation as on the client's hierarchy chart, and the rules for leave and requests.
export const TOP = "Top Management";
export const ASSOCIATE = "Associate Director";
export const OPERATIONS = "Operations";
export const SUPPORT_DIVISIONS = ["CRM & Support", "Business Development", "Digital Marketing", "GeM & Tenders", "HR & Admin", "Accounts & Finance"] as const;
export const DIVISIONS = [TOP, ASSOCIATE, OPERATIONS, ...SUPPORT_DIVISIONS] as const;

export type Person = { id: string; name: string; code: string; designation: string; division: string; branch: string; reportsTo: string; company: string; status: string; photo?: string };

/** Everyone below a person in the reporting line. */
export function teamOf(people: Person[], id: string): Set<string> {
  const byManager = new Map<string, string[]>();
  for (const p of people) if (p.reportsTo) byManager.set(p.reportsTo, [...(byManager.get(p.reportsTo) ?? []), p.id]);
  const out = new Set<string>(), queue = [id];
  while (queue.length) for (const child of byManager.get(queue.pop()!) ?? []) if (!out.has(child) && child !== id) { out.add(child); queue.push(child); }
  return out;
}

/** A person's managers, nearest first. */
export function managersOf(people: Person[], id: string): Person[] {
  const byId = new Map(people.map((p) => [p.id, p]));
  const out: Person[] = [];
  let next = byId.get(byId.get(id)?.reportsTo ?? "");
  while (next && !out.includes(next) && next.id !== id) { out.push(next); next = byId.get(next.reportsTo); }
  return out;
}

export const TASK_STATUSES = ["To Do", "In Progress", "Blocked", "Review", "Done"] as const;
export const PRIORITIES = ["Low", "Medium", "High", "Critical"] as const;

export const LEAVE_TYPES = { "Earned leave": 18, "Sick leave": 12, "Casual leave": 8 } as const; // days a year (sample policy)

/** Who a request step can go to. */
export const APPROVER_OPTIONS = ["Reporting manager", "HR & Admin", "Accounts & Finance", "Associate Director"] as const;
export const REQUEST_KINDS = ["Leave", "Overtime", "ID card", "Security dress / uniform", "System access", "Salary query", "Grievance"] as const;
