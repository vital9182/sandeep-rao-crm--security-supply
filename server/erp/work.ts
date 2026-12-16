// Tasks, employee requests and learning. These are personal, so every read and write is checked
// here against the person's place in the organisation (they are not exposed through /api/data).
import type { Express, NextFunction, Request, RequestHandler, Response } from "express";
import { sql, nextNumber } from "./db.js";
import { audit, notifyPerson } from "./extras.js";
import { APPROVER_OPTIONS, ASSOCIATE, LEAVE_TYPES, managersOf, Person, PRIORITIES, TASK_STATUSES, teamOf, TOP } from "../../shared/erp/org.js";

type Req = Request & { user?: any };
type Rec = Record<string, any> & { id: string };

const wrap = (fn: (req: Req, res: Response) => Promise<unknown>) => (req: Req, res: Response, next: NextFunction) => fn(req, res).catch(next);
class Refused extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export async function loadPeople(): Promise<Person[]> {
  const rows = await sql`select id, data->>'name' as name, data->>'code' as code, data->>'designation' as designation, coalesce(data->>'division', 'Operations') as division,
    coalesce(data->>'branch', '') as branch, coalesce(data->>'reportsTo', '') as "reportsTo", coalesce(data->>'company', '') as company, coalesce(data->>'status', 'Active') as status, data->>'photo' as photo
    from erp_records where collection = 'employees' order by data->>'code'`;
  return rows as unknown as Person[];
}

export const list = async (collection: string): Promise<Rec[]> =>
  (await sql`select id, data, created_at from erp_records where collection = ${collection} order by created_at, id`).map((r) => ({ ...r.data, id: r.id, createdAt: r.created_at }));
const one = async (collection: string, id: string): Promise<Rec> => {
  const [r] = await sql`select id, data from erp_records where collection = ${collection} and id = ${id}`;
  if (!r) throw new Refused("Not found.", 404);
  return { ...r.data, id: r.id };
};
const put = async (id: string, patch: object) => sql`update erp_records set data = data || ${sql.json(patch as any)}, updated_at = now() where id = ${id}`;
const create = async (collection: string, data: object) => (await sql`insert into erp_records (collection, data) values (${collection}, ${sql.json(data as any)}) returning id`)[0].id as string;

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const clean = (v: unknown, max = 2000) => String(v ?? "").trim().slice(0, max);

/** The signed-in person and what they may see. */
export async function context(req: Req) {
  const people = await loadPeople();
  const me = people.find((p) => p.id === req.user.employeeId);
  const team = me ? teamOf(people, me.id) : new Set<string>();
  return {
    people, me, team, admin: !!req.user.isAdmin,
    hr: !!me && me.division === "HR & Admin",
    name: (id: string) => people.find((p) => p.id === id)?.name ?? "—",
  };
}
type Ctx = Awaited<ReturnType<typeof context>>;
const mustBePerson = (c: Ctx) => {
  if (!c.me) throw new Refused("This login is not linked to an employee. Ask your administrator.", 403);
  return c.me;
};

// ---------------- Tasks ----------------

/** You can give work to yourself, your team and your own division; managers can also ask other managers. */
function canAssign(c: Ctx, toId: string) {
  if (c.admin || toId === c.me!.id || c.team.has(toId)) return true;
  const to = c.people.find((p) => p.id === toId);
  if (!to) return false;
  if (to.division === c.me!.division && to.division !== "Operations") return true;
  return c.team.size > 0 && c.people.some((p) => p.reportsTo === to.id);
}

export const canSeeTask = (c: Ctx, t: Rec) => c.admin || (!!c.me && [t.assigneeId, t.assignedBy].includes(c.me.id)) || c.team.has(t.assigneeId) || c.team.has(t.assignedBy);

/** Creates today's copy of every repeating task that is due today (once per rule and day). */
async function materializeRepeats() {
  const today = new Date();
  const date = isoDate(today);
  for (const r of await list("taskRepeats")) {
    const due = r.every === "Every day" ? today.getDay() !== 0 : r.every === "Every week" ? today.getDay() === Number(r.weekday) : today.getDate() === Number(r.monthDay);
    if (!due || r.paused) continue;
    const data = { title: r.title, description: r.description ?? "", assigneeId: r.assigneeId, assignedBy: r.createdBy, priority: r.priority, due: `${date}T${r.time || "18:00"}`, status: "To Do", acceptedAt: new Date().toISOString(), comments: [], repeatId: r.id, date, kind: "Scheduled", quadrant: Number(r.quadrant) || 2, hours: Number(r.hours) || 1, assignedAt: new Date().toISOString() };
    await sql`insert into erp_records (collection, data) values ('tasks', ${sql.json(data)}) on conflict do nothing`;
  }
}

// ---------------- Requests ----------------

const workingDays = (from: string, to: string) => {
  let n = 0;
  for (let d = new Date(`${from}T00:00:00`); d <= new Date(`${to}T00:00:00`) && n < 400; d.setDate(d.getDate() + 1)) if (d.getDay() !== 0) n++;
  return n;
};

export function leaveBalance(requests: Rec[], personId: string, year = new Date().getFullYear()) {
  return Object.entries(LEAVE_TYPES).map(([type, total]) => {
    const mine = requests.filter((r) => r.personId === personId && r.leaveType === type && String(r.from).startsWith(String(year)));
    const used = mine.filter((r) => r.status === "Approved").reduce((a, r) => a + r.days, 0);
    const pending = mine.filter((r) => r.status === "Pending").reduce((a, r) => a + r.days, 0);
    return { type, total, used, pending, left: total - used - pending };
  });
}

/** The person who handles a step: the manager, or the head of a support division. */
export function approverFor(c: { people: Person[] }, requester: Person, to: string): Person | undefined {
  const managers = managersOf(c.people, requester.id);
  if (to === "Reporting manager") return managers[0];
  if (to === "Associate Director") return c.people.find((p) => p.division === "Associate Director" && p.id !== requester.id) ?? managers[0];
  const members = c.people.filter((p) => p.division === to && p.status !== "Left");
  const head = members.find((p) => !members.some((m) => m.id === p.reportsTo));
  return head && head.id !== requester.id ? head : managers[0];
}

/** Adds where the request is now, when it is due and who it has been escalated to. */
export function decorate(c: Ctx, r: Rec) {
  const step = r.status === "Pending" ? r.steps[r.current] : null;
  let dueAt: string | null = null, overdueHours = 0, escalatedTo: string[] = [];
  if (step) {
    const due = new Date(step.startedAt).getTime() + step.slaHours * 3_600_000;
    dueAt = new Date(due).toISOString();
    overdueHours = Math.max(0, Math.floor((Date.now() - due) / 3_600_000));
    if (Date.now() > due) {
      // One level up for every full SLA period that passes
      const levels = Math.floor((Date.now() - due) / (step.slaHours * 3_600_000)) + 1;
      escalatedTo = managersOf(c.people, step.approverId).filter((p) => p.id !== r.personId).slice(0, levels).map((p) => p.id);
    }
  }
  const requester = c.people.find((p) => p.id === r.personId);
  const actors: string[] = step ? [step.approverId, ...escalatedTo] : [];
  return {
    ...r, personName: requester?.name ?? "—", personCode: requester?.code, division: requester?.division, branch: requester?.branch,
    steps: r.steps.map((s: any) => ({ ...s, approverName: c.name(s.approverId), decidedByName: s.decidedBy ? c.name(s.decidedBy) : "" })),
    withName: step ? c.name(step.approverId) : "", dueAt, overdueHours, escalatedNames: escalatedTo.map(c.name),
    forMe: !!step && r.personId !== c.me?.id && actors.includes(c.me?.id ?? ""),
    canDecide: !!step && r.personId !== c.me?.id && (c.admin || actors.includes(c.me?.id ?? "")),
    canSee: c.admin || c.hr || r.personId === c.me?.id || c.team.has(r.personId) || actors.includes(c.me?.id ?? "") || r.steps.some((s: any) => s.approverId === c.me?.id),
  };
}

async function markLeaveInAttendance(r: Rec, company: string) {
  const months = new Map<string, Record<string, string>>();
  for (let d = new Date(`${r.from}T00:00:00`); d <= new Date(`${r.to}T00:00:00`); d.setDate(d.getDate() + 1)) {
    if (d.getDay() === 0) continue;
    const month = isoDate(d).slice(0, 7);
    months.set(month, { ...months.get(month), [String(d.getDate())]: "L" });
  }
  for (const [month, days] of Array.from(months)) {
    const [row] = await sql`select id, data from erp_records where collection = 'attendance' and data->>'employeeId' = ${r.personId} and data->>'month' = ${month}`;
    if (row) await put(row.id, { days: { ...row.data.days, ...days } });
    else await create("attendance", { company, employeeId: r.personId, month, days, ot: {} });
  }
}

/** Raises a request for the signed-in person, after checking the rules. */
/** Who a request goes to, in order. The CEO, the Managing Director and the Associate Director do not ask their own boss for a uniform or an ID card (only leave and grievances go up), and nobody approves the same request twice in a row. */
export function routeFor(c: { people: Person[] }, me: Person, type: Rec) {
  const senior = [TOP, ASSOCIATE].includes(me.division);
  const steps = type.steps.filter((s: any) => APPROVER_OPTIONS.includes(s.to) && !(senior && s.to === "Reporting manager" && !["Leave", "Grievance"].includes(type.kind)))
    .map((s: any) => ({ to: s.to, label: s.label || s.to, slaHours: Number(s.slaHours) || 24, approverId: approverFor(c, me, s.to)?.id ?? "" }))
    .filter((s: any) => s.approverId);
  return steps.filter((s: any, i: number) => i === 0 || s.approverId !== steps[i - 1].approverId);
}

export async function createRequest(c: Ctx, b: Record<string, any>) {
  const me = mustBePerson(c);
  const type = await one("requestTypes", String(b.typeId));
  const data: Record<string, any> = { typeId: type.id, typeName: type.name, kind: type.kind, personId: me.id, company: me.company, reason: clean(b.reason), from: clean(b.from, 10), to: clean(b.to, 10) || clean(b.from, 10), detail: clean(b.detail, 200), attachment: clean(b.attachment, 300) };
  if (!data.reason) throw new Refused("Please give a reason.");
  if (["Leave", "Overtime"].includes(type.kind)) {
    if (!data.from) throw new Refused("Choose the date.");
    if (data.to < data.from) throw new Refused("The end date is before the start date.");
    data.days = workingDays(data.from, data.to);
  }
  if (type.kind === "Leave") {
    if (!(b.leaveType in LEAVE_TYPES)) throw new Refused("Choose the type of leave.");
    data.leaveType = b.leaveType;
    if (!data.days) throw new Refused("Those dates are a weekly off.");
    const balance = leaveBalance(await list("requests"), me.id, Number(data.from.slice(0, 4))).find((x) => x.type === b.leaveType)!;
    if (data.days > balance.left) throw new Refused(`You have only ${balance.left} day(s) of ${b.leaveType.toLowerCase()} left.`);
  }
  const now = new Date().toISOString();
  const steps = routeFor(c, me, type);
  data.number = await nextNumber("requests");
  data.steps = steps.map((s: any, i: number) => ({ ...s, startedAt: i === 0 ? now : null }));
  data.current = 0;
  data.status = steps.length ? "Pending" : "Approved";
  const id = await create("requests", data);
  return { id, number: data.number as string, withName: steps.length ? c.name(steps[0].approverId) : "" };
}

// ---------------- Learning ----------------

const appliesTo = (course: Rec, p: Person) => course.audience === "Everyone" || !course.audience || course.audience === p.division;
const dueDate = (course: Rec) => { const d = new Date(course.createdAt); d.setDate(d.getDate() + Number(course.dueDays || 15)); return isoDate(d); };
const state = (course: Rec, progress?: Rec) =>
  progress?.passedAt ? "Completed" : isoDate() > dueDate(course) && course.mandatory ? "Overdue" : progress?.video || progress?.doc ? "In progress" : "Not started";

export function registerWorkRoutes(app: Express, guard: RequestHandler) {
  app.get("/api/org", guard, wrap(async (_req, res) => res.json(await loadPeople())));

  // A person's own pay inputs only: never anyone else's
  app.get("/api/me/pay", guard, wrap(async (req, res) => {
    const id = req.user.employeeId;
    if (!id) return res.json({ employee: null });
    const rows = await sql`select id, collection, data from erp_records where
      (collection in ('sites', 'customers', 'structures', 'lwfRates')) or (collection = 'employees' and id = ${id})
      or (collection in ('attendance', 'advances', 'fines', 'damages', 'extraPay') and data->>'employeeId' = ${String(id)}) order by created_at, id`;
    const data: Record<string, any[]> = { employees: [], sites: [], customers: [], structures: [], lwfRates: [], attendance: [], advances: [], fines: [], damages: [], extraPay: [] };
    for (const r of rows) data[r.collection].push({ ...r.data, id: r.id });
    // Only the rules for this person's own post: other posts carry other people's pay
    const own = data.employees[0];
    data.structures = data.structures.filter((x) => x.siteId === own?.siteId && x.designation === own?.designation);
    data.sites = data.sites.filter((x) => x.id === own?.siteId);
    // Client records carry commercial details the employee does not need
    data.customers = data.customers.filter((x) => x.id === data.sites[0]?.customerId).map((x) => ({ id: x.id, name: x.name }));
    res.json({ employee: id, data });
  }));

  app.get("/api/tasks", guard, wrap(async (req, res) => {
    const c = await context(req);
    await materializeRepeats();
    res.json((await list("tasks")).filter((t) => canSeeTask(c, t)));
  }));

  app.post("/api/tasks", guard, wrap(async (req, res) => {
    const c = await context(req);
    const me = mustBePerson(c);
    const b = req.body ?? {};
    if (!clean(b.title) || !b.assigneeId || !b.due) throw new Refused("A task needs a title, a person and a due date.");
    if (!canAssign(c, b.assigneeId)) throw new Refused("You can give work to your own team, your division, or other managers.", 403);
    await create("tasks", {
      title: clean(b.title, 200), description: clean(b.description), assigneeId: b.assigneeId, assignedBy: me.id,
      priority: PRIORITIES.includes(b.priority) ? b.priority : "Medium", due: clean(b.due, 16), status: "To Do",
      acceptedAt: b.assigneeId === me.id ? new Date().toISOString() : null, comments: [],
      kind: "Ad-hoc", quadrant: [1, 2, 3, 4].includes(Number(b.quadrant)) ? Number(b.quadrant) : 2, hours: Math.min(40, Math.max(0, Number(b.hours) || 1)), assignedAt: new Date().toISOString(),
    });
    res.json({ ok: true });
  }));

  app.post("/api/tasks/:id", guard, wrap(async (req, res) => {
    const c = await context(req);
    const me = mustBePerson(c);
    const t = await one("tasks", req.params.id);
    if (!canSeeTask(c, t)) throw new Refused("You cannot see this task.", 403);
    const { action, value, due } = req.body ?? {};
    const mine = t.assigneeId === me.id;
    const boss = c.admin || t.assignedBy === me.id || c.team.has(t.assigneeId);
    const note = (text: string) => [...(t.comments ?? []), { by: me.name, at: new Date().toISOString(), text }];

    if (action === "accept") {
      if (!mine || t.acceptedAt) throw new Refused("Only the person it was sent to can accept it.", 403);
      await put(t.id, { acceptedAt: new Date().toISOString(), due: clean(due, 16) || t.due });
    } else if (action === "decline") {
      if (!mine || t.acceptedAt) throw new Refused("Only the person it was sent to can decline it.", 403);
      if (!clean(value)) throw new Refused("Write a reason for declining.");
      // Goes back to whoever sent it, with the reason
      await put(t.id, { assigneeId: t.assignedBy, acceptedAt: new Date().toISOString(), declinedBy: me.name, status: "To Do", comments: note(`Declined: ${clean(value)}`) });
    } else if (action === "status") {
      if (!mine && !boss) throw new Refused("You cannot move this task.", 403);
      if (!TASK_STATUSES.includes(value)) throw new Refused("Unknown status.");
      if (!t.acceptedAt) throw new Refused("Accept the task first.");
      await put(t.id, { status: value, ...(value === "Done" ? { doneAt: new Date().toISOString() } : {}) });
    } else if (action === "verify") {
      // The person who gave the work checks it and rates its quality; nobody verifies their own work
      if (mine || !boss) throw new Refused("Only the person who gave this work, or their manager, can verify it.", 403);
      if (t.status !== "Done") throw new Refused("Only finished work can be verified.");
      const quality = Math.min(5, Math.max(1, Math.round(Number(value))));
      if (!quality) throw new Refused("Give a rating from 1 to 5.");
      await put(t.id, { verified: true, quality, verifiedBy: me.id, verifiedAt: new Date().toISOString(), comments: note(`Verified, quality ${quality}/5${clean(req.body?.note) ? `: ${clean(req.body.note)}` : ""}`) });
    } else if (action === "rework") {
      if (mine || !boss) throw new Refused("Only the person who gave this work, or their manager, can send it back.", 403);
      if (!clean(value)) throw new Refused("Say what needs to be corrected.");
      await put(t.id, { status: "In Progress", verified: false, doneAt: null, rework: Number(t.rework || 0) + 1, comments: note(`Sent back for rework: ${clean(value)}`) });
    } else if (action === "comment") {
      if (!clean(value)) throw new Refused("Write a comment first.");
      await put(t.id, { comments: note(clean(value)) });
    } else if (action === "reassign") {
      if (!boss && !mine) throw new Refused("You cannot reassign this task.", 403);
      if (!canAssign(c, value)) throw new Refused("You cannot give work to this person.", 403);
      await put(t.id, { assigneeId: value, assignedBy: me.id, acceptedAt: value === me.id ? new Date().toISOString() : null, declinedBy: null, comments: note(`Reassigned to ${c.name(value)}`) });
    } else if (action === "delete") {
      if (!c.admin && t.assignedBy !== me.id) throw new Refused("Only the person who gave this task can delete it.", 403);
      await sql`delete from erp_records where id = ${t.id}`;
    } else throw new Refused("Unknown action.");
    res.json({ ok: true });
  }));

  app.get("/api/repeats", guard, wrap(async (req, res) => {
    const c = await context(req);
    res.json((await list("taskRepeats")).filter((r) => c.admin || r.createdBy === c.me?.id || r.assigneeId === c.me?.id));
  }));
  app.post("/api/repeats", guard, wrap(async (req, res) => {
    const c = await context(req);
    const me = mustBePerson(c);
    const b = req.body ?? {};
    if (!clean(b.title) || !b.assigneeId) throw new Refused("A repeating task needs a title and a person.");
    if (!canAssign(c, b.assigneeId)) throw new Refused("You cannot give work to this person.", 403);
    await create("taskRepeats", { title: clean(b.title, 200), assigneeId: b.assigneeId, createdBy: me.id, priority: b.priority || "Medium", every: b.every || "Every day", weekday: b.weekday ?? 1, monthDay: b.monthDay ?? 1, time: b.time || "18:00" });
    res.json({ ok: true });
  }));
  app.delete("/api/repeats/:id", guard, wrap(async (req, res) => {
    const c = await context(req);
    const r = await one("taskRepeats", req.params.id);
    if (!c.admin && r.createdBy !== c.me?.id) throw new Refused("Only the person who set this up can delete it.", 403);
    await sql`delete from erp_records where id = ${r.id}`;
    res.status(204).end();
  }));

  app.get("/api/requests", guard, wrap(async (req, res) => {
    const c = await context(req);
    const [requests, types] = await Promise.all([list("requests"), list("requestTypes")]);
    res.json({
      requests: requests.map((r) => decorate(c, r)).filter((r) => r.canSee).reverse(),
      types: types.map((t) => ({ ...t, route: c.me ? routeFor(c, c.me, t).map((s: any) => ({ ...s, approverName: c.name(s.approverId) })) : t.steps })),
      balance: c.me ? leaveBalance(requests, c.me.id) : [],
    });
  }));

  app.post("/api/requests", guard, wrap(async (req, res) => {
    res.json(await createRequest(await context(req), req.body ?? {}));
  }));

  app.post("/api/requests/:id", guard, wrap(async (req, res) => {
    const c = await context(req);
    const r = await one("requests", req.params.id);
    const view = decorate(c, r);
    const { action, note } = req.body ?? {};
    if (action === "withdraw") {
      if (r.personId !== c.me?.id || r.status !== "Pending") throw new Refused("You can only withdraw your own pending request.", 403);
      await put(r.id, { status: "Withdrawn" });
      return res.json({ ok: true });
    }
    if (!view.canDecide) throw new Refused("This request is not waiting for you.", 403);
    if (!["approve", "reject"].includes(action)) throw new Refused("Unknown action.");
    if (action === "reject" && !clean(note)) throw new Refused("Write a reason so the person knows why.");
    const now = new Date().toISOString();
    const steps = r.steps.map((s: any) => ({ ...s }));
    Object.assign(steps[r.current], { decidedAt: now, decidedBy: c.me?.id ?? "", decision: action === "approve" ? "Approved" : "Rejected", note: clean(note) });
    const last = r.current === steps.length - 1;
    const status = action === "reject" ? "Rejected" : last ? "Approved" : "Pending";
    if (status === "Pending") steps[r.current + 1].startedAt = now;
    await put(r.id, { steps, status, current: status === "Pending" ? r.current + 1 : r.current, ...(status !== "Pending" ? { closedAt: now } : {}) });
    if (status === "Approved" && r.kind === "Leave") await markLeaveInAttendance(r, r.company);
    await audit(req.user, `Request ${action === "approve" ? "approved" : "rejected"}`, "requests", r.id, `${r.typeName} for ${c.name(r.personId)}`);
    if (status !== "Pending") {
      void notifyPerson(r.personId, `${r.typeName}: ${status.toLowerCase()}`, `Your ${r.typeName.toLowerCase()} request has been ${status.toLowerCase()}${action === "reject" && note ? `. Reason: ${clean(note)}` : "."}`, "Request decision");
    }
    res.json({ status });
  }));

  app.get("/api/learning", guard, wrap(async (req, res) => {
    const c = await context(req);
    if (!c.me) return res.json([]);
    const [courses, progress] = await Promise.all([list("courses"), list("progress")]);
    res.json(courses.filter((x) => appliesTo(x, c.me!)).map((x) => {
      const p = progress.find((y) => y.courseId === x.id && y.personId === c.me!.id);
      // The correct answers never leave the server
      return { ...x, quiz: (x.quiz ?? []).map((q: any) => ({ q: q.q, a: q.a, b: q.b, c: q.c })), due: dueDate(x), state: state(x, p), video: !!p?.video, doc: !!p?.doc, score: p?.score ?? null, passedAt: p?.passedAt ?? null };
    }));
  }));

  app.post("/api/learning/:id", guard, wrap(async (req, res) => {
    const c = await context(req);
    const me = mustBePerson(c);
    const course = await one("courses", req.params.id);
    if (!appliesTo(course, me)) throw new Refused("This course is not assigned to you.", 403);
    const existing = (await list("progress")).find((p) => p.courseId === course.id && p.personId === me.id);
    const { step, answers } = req.body ?? {};
    let patch: Record<string, any>, result: Record<string, any> = { ok: true };
    if (step === "video" || step === "doc") patch = { [step]: true };
    else if (step === "quiz") {
      const quiz = course.quiz ?? [];
      if ((course.videoUrl && !existing?.video) || ((course.reading || course.document) && !existing?.doc)) throw new Refused("Finish the video and the reading first.");
      const right = quiz.filter((q: any, i: number) => answers?.[i] === q.answer).length;
      const score = quiz.length ? Math.round((right / quiz.length) * 100) : 100;
      const passed = score >= Number(course.passPct || 60);
      patch = { score, attempts: (existing?.attempts ?? 0) + 1, ...(passed ? { passedAt: new Date().toISOString() } : {}) };
      result = { score, passed };
    } else throw new Refused("Unknown step.");
    if (existing) await put(existing.id, patch);
    else await create("progress", { personId: me.id, courseId: course.id, ...patch });
    res.json(result);
  }));

  app.get("/api/learning/report", guard, wrap(async (req, res) => {
    const c = await context(req);
    if (!c.admin && !c.hr && !c.team.size) throw new Refused("Only managers and HR can see this.", 403);
    const [courses, progress] = await Promise.all([list("courses"), list("progress")]);
    const done = new Map(progress.map((p) => [`${p.personId}|${p.courseId}`, p]));
    const people = c.people.filter((p) => p.status !== "Left" && (c.admin || c.hr || c.team.has(p.id)));
    res.json(people.flatMap((p) => courses.filter((x) => x.mandatory && appliesTo(x, p)).map((x) => {
      const pr = done.get(`${p.id}|${x.id}`);
      return { id: `${p.id}|${x.id}`, code: p.code, name: p.name, division: p.division, branch: p.branch, course: x.title, due: dueDate(x), state: state(x, pr), score: pr?.score ?? "" };
    })));
  }));

  app.use(["/api/me/pay", "/api/tasks", "/api/repeats", "/api/requests", "/api/learning", "/api/org"], (err: any, _req: Request, res: Response, next: NextFunction) =>
    err instanceof Refused ? res.status(err.status).json({ message: err.message }) : next(err));
}
