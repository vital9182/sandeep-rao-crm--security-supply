// Extra server rules: audit trail, month lock, self check-in with site boundary, location trail,
// Excel import at go-live, and email / WhatsApp / SMS notifications.
import { inScope, scopeOf } from "./scope.js";
import type { Express, NextFunction, Request, RequestHandler, Response } from "express";
import nodemailer, { type Transporter } from "nodemailer";
import { sql } from "./db.js";
import { MODULES, collectionAccess } from "../../shared/erp/modules.js";
import type { Field } from "../../shared/erp/modules.js";
import { DEFAULT_RADIUS, IMPORTABLE, LOCKED_COLLECTIONS, MAX_ACCURACY, distanceMeters, isMonth } from "../../shared/erp/extras.js";

type Req = Request & { user?: any };
type Rec = Record<string, any> & { id: string };

/** An error whose message is safe to show the person. */
export class Refused extends Error {
  refused = true;
  constructor(message: string, public status = 400) { super(message); }
}
const wrap = (fn: (req: Req, res: Response) => Promise<unknown>) => (req: Req, res: Response, next: NextFunction) => fn(req, res).catch(next);

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const clock = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// ------------------------------------------------------------------ Audit trail

const BULKY = /photo|doc$|document|file/i;
const short = (v: unknown): string => {
  if (v === null || v === undefined || v === "") return "empty";
  if (typeof v === "string") return v.startsWith("data:") || v.startsWith("/api/files") ? "(file)" : v.length > 60 ? `${v.slice(0, 57)}…` : v;
  if (Array.isArray(v)) return `${v.length} item(s)`;
  if (typeof v === "object") return "(changed)";
  return String(v);
};

/** What changed between two versions of a record, as short readable lines. */
export function diff(before: Rec | Record<string, any>, after: Record<string, any>) {
  const out: { field: string; from: string; to: string }[] = [];
  for (const key of Object.keys(after)) {
    if (["id", "createdAt", "updatedAt"].includes(key)) continue;
    if (JSON.stringify(before[key] ?? null) === JSON.stringify(after[key] ?? null)) continue;
    out.push({ field: key, from: BULKY.test(key) ? "(file)" : short(before[key]), to: BULKY.test(key) ? "(file)" : short(after[key]) });
  }
  return out;
}

export const summaryOf = (data: Record<string, any>) => String(data.name ?? data.number ?? data.title ?? data.month ?? data.code ?? data.type ?? "").slice(0, 80);

/** A readable line for the audit trail: the record's own name plus the employee or client it belongs to. */
export async function describe(data: Record<string, any>) {
  const base = summaryOf(data);
  const parent = data.employeeId || data.customerId || data.siteId;
  if (!parent || data.name) return base;
  const [p] = await sql`select data->>'name' as name from erp_records where id = ${String(parent)}`.catch(() => []);
  return [p?.name, base].filter(Boolean).join(" · ");
}

export async function audit(user: { userId?: string; name?: string } | undefined, action: string, collection: string, recordId: string | null, summary: string, changes?: unknown) {
  try {
    await sql`insert into erp_records (collection, data) values ('auditLog', ${sql.json({ at: new Date().toISOString(), userId: user?.userId ?? "system", who: user?.name ?? "System", action, collection, recordId, summary, changes: changes ?? null } as any)})`;
  } catch (e) { console.error("audit failed", e); }
}

// ------------------------------------------------------------------ Month lock

export async function assertUnlocked(collection: string, data: Record<string, any>) {
  const monthOf = LOCKED_COLLECTIONS[collection];
  if (!monthOf) return;
  const month = monthOf(data);
  if (!isMonth(month)) return;
  const [lock] = await sql`select 1 from erp_records where collection = 'monthLocks' and data->>'month' = ${month} limit 1`;
  if (lock) throw new Refused(`${month} is closed, so this cannot be changed. An administrator can reopen it in Payroll > Month Close.`, 423);
}

/** Server-side rules for writes to a few collections. Returns the (possibly adjusted) record. */
export async function beforeWrite(op: "create" | "delete", collection: string, data: Record<string, any>, user: any) {
  if (collection === "monthLocks") {
    if (op === "delete" && !user.isAdmin) throw new Refused("Only an administrator can reopen a closed month.", 403);
    if (op === "create") {
      if (!isMonth(data.month)) throw new Refused("Choose the month to close.");
      const [existing] = await sql`select 1 from erp_records where collection = 'monthLocks' and data->>'month' = ${data.month} limit 1`;
      if (existing) throw new Refused("That month is already closed.", 409);
      return { ...data, lockedBy: user.name, lockedAt: new Date().toISOString() };
    }
  }
  return data;
}

// ------------------------------------------------------------------ Notifications

type Channel = "WhatsApp" | "SMS" | "Email";
const emailReady = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
const hookReady = () => !!process.env.NOTIFY_WEBHOOK_URL;
let mailer: Transporter | null = null;

const phoneOf = (raw: unknown) => {
  const digits = String(raw ?? "").replace(/\D/g, "");
  return digits.length === 10 ? `+91${digits}` : digits.length >= 11 ? `+${digits}` : "";
};

async function deliver(channel: Channel, to: string, subject: string, body: string): Promise<{ status: string; error?: string }> {
  try {
    if (channel === "Email") {
      if (!emailReady()) return { status: "Simulated" };
      const port = Number(process.env.SMTP_PORT || 465);
      mailer ??= nodemailer.createTransport({ host: process.env.SMTP_HOST, port, secure: port === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
      await mailer.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject, text: body });
      return { status: "Sent" };
    }
    if (!hookReady()) return { status: "Simulated" };
    const res = await fetch(process.env.NOTIFY_WEBHOOK_URL!, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(process.env.NOTIFY_WEBHOOK_TOKEN ? { Authorization: `Bearer ${process.env.NOTIFY_WEBHOOK_TOKEN}` } : {}) },
      body: JSON.stringify({ channel, to, subject, message: body }),
    });
    return res.ok ? { status: "Sent" } : { status: "Failed", error: `Gateway answered ${res.status}` };
  } catch (e: any) {
    return { status: "Failed", error: String(e?.message ?? e).slice(0, 200) };
  }
}

/** Records the message in the outbox and tries to send it. Without a provider it is kept as "Simulated". */
export async function sendMessage(m: { channel: Channel; to: string; subject: string; body: string; personId?: string; personName?: string; kind: string; company?: string }) {
  const result = await deliver(m.channel, m.to, m.subject, m.body);
  await sql`insert into erp_records (collection, data) values ('outbox', ${sql.json({ ...m, ...result, at: new Date().toISOString() } as any)})`;
  return result.status;
}

/** Tells one employee by WhatsApp / SMS (their phone) and by email (when they have one). Never throws. */
export async function notifyPerson(personId: string, subject: string, body: string, kind: string) {
  try {
    const [p] = await sql`select data from erp_records where id = ${personId} and collection = 'employees'`;
    if (!p) return;
    const phone = phoneOf(p.data.phone), email = String(p.data.email ?? "").trim();
    const base = { subject, body, personId, personName: p.data.name, kind, company: p.data.company };
    const channel: Channel = process.env.NOTIFY_PHONE_CHANNEL === "SMS" ? "SMS" : "WhatsApp";
    if (phone) await sendMessage({ ...base, channel, to: phone });
    if (email) await sendMessage({ ...base, channel: "Email", to: email });
  } catch (e) { console.error("notify failed", e); }
}

/** notifyPerson for many people at once: one lookup, delivery in small groups, one bulk insert. A month of slips takes seconds, not minutes. */
export async function notifyPeople(items: { personId: string; subject: string; body: string; kind: string }[]) {
  if (!items.length) return 0;
  try {
    const ids = Array.from(new Set(items.map((i) => i.personId)));
    const people = new Map((await sql`select id, data from erp_records where collection = 'employees' and id in ${sql(ids)}`).map((p) => [p.id, p.data as Rec]));
    const channel: Channel = process.env.NOTIFY_PHONE_CHANNEL === "SMS" ? "SMS" : "WhatsApp";
    const queue: { channel: Channel; to: string; subject: string; body: string; personId: string; personName: string; kind: string; company: string }[] = [];
    for (const it of items) {
      const p = people.get(it.personId);
      if (!p) continue;
      const phone = phoneOf(p.phone), email = String(p.email ?? "").trim();
      const base = { subject: it.subject, body: it.body, personId: it.personId, personName: p.name, kind: it.kind, company: p.company };
      if (phone) queue.push({ ...base, channel, to: phone });
      if (email) queue.push({ ...base, channel: "Email", to: email });
    }
    const done: Record<string, unknown>[] = [];
    for (let i = 0; i < queue.length; i += 25) {
      done.push(...await Promise.all(queue.slice(i, i + 25).map(async (m) => ({ ...m, ...(await deliver(m.channel, m.to, m.subject, m.body)), at: new Date().toISOString() }))));
    }
    for (let i = 0; i < done.length; i += 500) {
      await sql`insert into erp_records ${sql(done.slice(i, i + 500).map((r) => ({ collection: "outbox", data: sql.json(r as any) })))}`;
    }
    return done.length;
  } catch (e) { console.error("notify failed", e); return 0; }
}

// ------------------------------------------------------------------ Expiry

const DAY = 86_400_000;
export type Expiry = { kind: string; who: string; personId?: string; what: string; date: string; days: number };

export async function expiries(withinDays = 30): Promise<Expiry[]> {
  const today = new Date(`${isoDate()}T00:00:00`).getTime();
  const days = (d: string) => Math.round((new Date(`${d.slice(0, 10)}T00:00:00`).getTime() - today) / DAY);
  const rows = await sql`select id, collection, data from erp_records where collection in ('employees', 'contracts', 'customers')`;
  const customers = new Map(rows.filter((r) => r.collection === "customers").map((r) => [r.id, r.data.name]));
  const out: Expiry[] = [];
  for (const r of rows) {
    if (r.collection === "contracts" && r.data.endDate) out.push({ kind: "Contract", who: String(customers.get(r.data.customerId) ?? ""), what: String(r.data.title ?? "Contract"), date: r.data.endDate, days: days(r.data.endDate) });
    if (r.collection === "employees" && r.data.status !== "Left") {
      if (r.data.policeValidTill) out.push({ kind: "Police verification", who: r.data.name, personId: r.id, what: "Police verification", date: r.data.policeValidTill, days: days(r.data.policeValidTill) });
      if (r.data.licenceValidTill) out.push({ kind: "Licence", who: r.data.name, personId: r.id, what: "Security / arms licence", date: r.data.licenceValidTill, days: days(r.data.licenceValidTill) });
    }
  }
  return out.filter((e) => e.days <= withinDays).sort((a, b) => a.days - b.days);
}

// ------------------------------------------------------------------ Attendance from check-ins

async function markPresent(employee: Rec, date: string) {
  const month = date.slice(0, 7), day = String(Number(date.slice(8, 10)));
  await assertUnlocked("attendance", { month });
  const [row] = await sql`select id, data from erp_records where collection = 'attendance' and data->>'employeeId' = ${employee.id} and data->>'month' = ${month}`;
  if (row) {
    const current = row.data.days?.[day];
    if (current && current !== "A") return; // leave, weekly off or an office entry stays as it is
    await sql`update erp_records set data = data || ${sql.json({ days: { ...row.data.days, [day]: "P" } } as any)}, updated_at = now() where id = ${row.id}`;
  } else {
    await sql`insert into erp_records (collection, data) values ('attendance', ${sql.json({ company: employee.company, employeeId: employee.id, month, days: { [day]: "P" }, ot: {} } as any)})`;
  }
}

const num = (v: unknown) => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v));

// ------------------------------------------------------------------ Routes

type Helpers = {
  guard: RequestHandler;
  insert: (collection: string, input: any, db?: any) => Promise<Rec>;
  allowedCompany: (user: any, data: any) => boolean;
};

export function registerExtras(app: Express, { guard, insert, allowedCompany }: Helpers) {
  const can = (key: string) => (req: Req, _res: Response, next: NextFunction) =>
    req.user.access.includes(key) ? next() : next(new Refused("You do not have access to this.", 403));
  const myEmployee = async (req: Req) => {
    const id = req.user.employeeId;
    const [e] = id ? await sql`select id, data from erp_records where id = ${id} and collection = 'employees'` : [];
    if (!e) throw new Refused("This login is not linked to an employee. Ask your administrator.", 403);
    return { ...e.data, id: e.id } as Rec;
  };
  const siteOf = async (siteId: string | undefined) => {
    const [s] = siteId ? await sql`select id, data from erp_records where id = ${siteId} and collection = 'sites'` : [];
    return s ? ({ ...s.data, id: s.id } as Rec) : null;
  };

  // ---- Self check-in -----------------------------------------------------------
  app.get("/api/me/attendance", guard, wrap(async (req, res) => {
    const me = await myEmployee(req);
    const site = await siteOf(me.siteId);
    const rows = await sql`select data from erp_records where collection = 'checkins' and data->>'employeeId' = ${me.id} and data->>'date' >= ${isoDate(new Date(Date.now() - 14 * DAY))} order by created_at`;
    const month = isoDate().slice(0, 7);
    const [att] = await sql`select data from erp_records where collection = 'attendance' and data->>'employeeId' = ${me.id} and data->>'month' = ${month}`;
    res.json({
      employee: { id: me.id, name: me.name, code: me.code },
      site: site ? { id: site.id, name: site.name, lat: num(site.lat), lng: num(site.lng), radius: num(site.radius) ?? DEFAULT_RADIUS } : null,
      checkins: rows.map((r) => r.data),
      marks: att?.data?.days ?? {},
      today: isoDate(),
    });
  }));

  app.post("/api/me/checkin", guard, wrap(async (req, res) => {
    const me = await myEmployee(req);
    const b = req.body ?? {};
    if (!["In", "Out"].includes(b.type)) throw new Refused("Choose check in or check out.");
    const lat = num(b.lat), lng = num(b.lng), accuracy = num(b.accuracy);
    if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Refused("Your location is needed to check in. Allow location access and try again.");
    // A check-in saved on the phone while offline keeps its own time, but never from the future or older than 3 days
    let when = new Date();
    if (b.at) {
      const t = new Date(String(b.at));
      if (Number.isNaN(t.getTime()) || t.getTime() > Date.now() + 120_000 || t.getTime() < Date.now() - 3 * DAY) throw new Refused("That check-in is too old to accept. Ask your supervisor to mark you present.");
      when = t;
    }
    const date = isoDate(when), time = clock(when);
    const site = await siteOf(me.siteId);
    const sitePoint = site && num(site.lat) !== null && num(site.lng) !== null ? { lat: Number(site.lat), lng: Number(site.lng) } : null;
    const radius = num(site?.radius) ?? DEFAULT_RADIUS;
    const distance = sitePoint ? distanceMeters({ lat, lng }, sitePoint) : null;
    let status = "Verified";
    if (!sitePoint) status = "Site has no map pin";
    else if (accuracy !== null && accuracy > MAX_ACCURACY) status = "Unclear location";
    else if (distance! > radius) status = "Outside site";

    if (b.type === "In") await assertUnlocked("attendance", { month: date.slice(0, 7) });
    const earlier = await sql`select data from erp_records where collection = 'checkins' and data->>'employeeId' = ${me.id} and data->>'date' = ${date} order by data->>'at'`;
    const last = earlier.at(-1)?.data;
    if (b.type === "In" && last?.type === "In") throw new Refused(`You are already checked in since ${last.time}.`, 409);
    if (b.type === "Out" && last?.type !== "In") throw new Refused("Check in first.", 409);

    const saved = await insert("checkins", {
      company: me.company, employeeId: me.id, siteId: me.siteId ?? "", date, time, at: when.toISOString(), type: b.type, lat, lng, accuracy, distance, radius, status,
      photo: typeof b.photo === "string" && b.photo.startsWith("/api/files/") ? b.photo : "",
    });
    let present = false;
    if (b.type === "In" && status === "Verified") { await markPresent(me, date); present = true; }
    await audit(req.user, `Check ${b.type === "In" ? "in" : "out"} (${status})`, "checkins", saved.id, `${me.name} at ${time}`);
    res.json({ status, distance, radius, present, time });
  }));

  app.post("/api/checkins/:id/accept", guard, can("operations.checkins"), wrap(async (req, res) => {
    const [c] = await sql`select id, data from erp_records where id = ${req.params.id} and collection = 'checkins'`;
    if (!c || !allowedCompany(req.user, c.data) || !inScope(await scopeOf(req.user), "checkins", c.data)) throw new Refused("Check-in not found.", 404);
    const [e] = await sql`select id, data from erp_records where id = ${c.data.employeeId} and collection = 'employees'`;
    if (!e) throw new Refused("Employee not found.", 404);
    if (c.data.type === "In") await markPresent({ ...e.data, id: e.id }, c.data.date);
    await sql`update erp_records set data = data || ${sql.json({ status: "Accepted", acceptedBy: req.user.name, acceptedAt: new Date().toISOString() } as any)}, updated_at = now() where id = ${c.id}`;
    await audit(req.user, "Accepted check-in", "checkins", c.id, `${e.data.name} on ${c.data.date}`);
    res.json({ ok: true });
  }));

  // ---- Location trail ----------------------------------------------------------
  app.post("/api/me/trail", guard, wrap(async (req, res) => {
    const me = await myEmployee(req);
    const points = (Array.isArray(req.body?.points) ? req.body.points : []).slice(0, 200)
      .map((p: any) => ({ lat: num(p.lat), lng: num(p.lng), acc: num(p.accuracy), at: new Date(String(p.at ?? Date.now())) }))
      .filter((p: any) => p.lat !== null && p.lng !== null && !Number.isNaN(p.at.getTime()) && p.at.getTime() <= Date.now() + 120_000 && p.at.getTime() >= Date.now() - 3 * DAY);
    const byDate = new Map<string, any[]>();
    for (const p of points) byDate.set(isoDate(p.at), [...(byDate.get(isoDate(p.at)) ?? []), { lat: p.lat, lng: p.lng, acc: p.acc, t: `${pad(p.at.getHours())}:${pad(p.at.getMinutes())}:${pad(p.at.getSeconds())}` }]);
    for (const [date, list] of Array.from(byDate)) {
      const [row] = await sql`select id, data from erp_records where collection = 'trails' and data->>'employeeId' = ${me.id} and data->>'date' = ${date}`;
      if (!row) await sql`insert into erp_records (collection, data) values ('trails', ${sql.json({ company: me.company, employeeId: me.id, date, points: list } as any)})`;
      else if ((row.data.points?.length ?? 0) < 3000) await sql`update erp_records set data = jsonb_set(data, '{points}', coalesce(data->'points', '[]'::jsonb) || ${JSON.stringify(list)}::jsonb), updated_at = now() where id = ${row.id}`;
    }
    res.json({ saved: points.length });
  }));

  // ---- Import from Excel at go-live -------------------------------------------
  app.post("/api/import/:collection", guard, wrap(async (req, res) => {
    const collection = String(req.params.collection);
    if (!IMPORTABLE.includes(collection) || !collectionAccess(req.user.access).write.has(collection)) throw new Refused("You cannot import into this list.", 403);
    const rows: Record<string, unknown>[] = Array.isArray(req.body?.rows) ? req.body.rows.slice(0, 3000) : [];
    if (!rows.length) throw new Refused("The file has no rows.");
    const fields: Field[] = MODULES.flatMap((m) => m.screens).find((s) => s.collection === collection)!.fields!.filter((f) => !["file", "photo", "lines", "multiref"].includes(f.type ?? "text"));
    const refRows = async (c: string) => (await sql`select id, data from erp_records where collection = ${c}`).map((r) => ({ id: r.id, ...r.data }) as Rec);
    const refs: Record<string, Rec[]> = {};
    for (const f of fields) if (f.type === "ref" && f.ref && !refs[f.ref]) refs[f.ref] = await refRows(f.ref);
    const existing = await refRows(collection);
    const seen = new Set(existing.map((r) => (collection === "employees" ? String(r.phone) : collection === "sites" ? `${r.customerId}|${String(r.name).toLowerCase()}` : String(r.name).toLowerCase())));
    const label = (f: Field) => f.label.toLowerCase();
    const errors: { row: number; message: string }[] = [];
    const good: Record<string, any>[] = [];
    rows.forEach((raw, i) => {
      const get = (f: Field) => { const hit = Object.keys(raw).find((k) => k.trim().toLowerCase() === label(f)); return hit === undefined ? "" : String(raw[hit] ?? "").trim(); };
      const rec: Record<string, any> = {};
      const problems: string[] = [];
      for (const f of fields) {
        const v = get(f);
        if (!v) { if (f.default !== undefined) rec[f.key] = f.default; else if (f.required) problems.push(`${f.label} is missing`); continue; }
        if (f.type === "select") { const o = f.options?.find((x) => x.toLowerCase() === v.toLowerCase()); if (o) rec[f.key] = o; else problems.push(`${f.label} "${v}" is not one of: ${f.options?.join(", ")}`); }
        else if (f.type === "number") { const n = Number(v.replace(/,/g, "")); if (Number.isNaN(n)) problems.push(`${f.label} must be a number`); else rec[f.key] = n; }
        else if (f.type === "date") { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v) ?? (() => { const x = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(v); return x ? [v, x[3], pad(+x[2]), pad(+x[1])] : null; })(); if (m) rec[f.key] = `${m[1]}-${m[2]}-${m[3]}`; else problems.push(`${f.label} must be a date like 2026-04-30 or 30/04/2026`); }
        else if (f.type === "ref") {
          const pool = refs[f.ref!] ?? [];
          const hit = pool.find((x) => String(x.name ?? x.code).toLowerCase() === v.toLowerCase() || String(x.code ?? "").toLowerCase() === v.toLowerCase());
          if (hit) rec[f.key] = hit.id; else problems.push(`${f.label} "${v}" was not found`);
        } else rec[f.key] = v;
      }
      const dup = collection === "employees" ? String(rec.phone ?? "") : collection === "sites" ? `${rec.customerId}|${String(rec.name ?? "").toLowerCase()}` : String(rec.name ?? "").toLowerCase();
      if (!problems.length && dup && seen.has(dup)) problems.push("already exists");
      if (problems.length) errors.push({ row: i + 2, message: problems.join("; ") });
      else { seen.add(dup); good.push(rec); }
    });
    const allowed = good.filter((r) => allowedCompany(req.user, r));
    if (!req.body?.dryRun && allowed.length) {
      await sql.begin(async (tx) => { for (const r of allowed) await insert(collection, collection === "employees" ? { status: "Active", ...r } : r, tx); });
      await audit(req.user, "Imported from Excel", collection, null, `${allowed.length} row(s) added, ${errors.length} skipped`);
    }
    res.json({ ok: allowed.length, errors, dryRun: !!req.body?.dryRun });
  }));

  // ---- Notifications ------------------------------------------------------------
  app.get("/api/notify/status", guard, wrap(async (_req, res) => {
    res.json({ email: emailReady(), phone: hookReady(), channel: process.env.NOTIFY_PHONE_CHANNEL === "SMS" ? "SMS" : "WhatsApp" });
  }));

  app.post("/api/outbox/:id/retry", guard, can("control.outbox"), wrap(async (req, res) => {
    const [m] = await sql`select id, data from erp_records where id = ${req.params.id} and collection = 'outbox'`;
    if (!m) throw new Refused("Message not found.", 404);
    const result = await deliver(m.data.channel, m.data.to, m.data.subject, m.data.body);
    await sql`update erp_records set data = data || ${sql.json({ ...result, error: result.error ?? "", at: new Date().toISOString() } as any)}, updated_at = now() where id = ${m.id}`;
    res.json(result);
  }));

  app.get("/api/expiries", guard, can("compliance.expiry"), wrap(async (_req, res) => { const scope = await scopeOf((_req as any).user); res.json((await expiries(60)).filter((e: any) => !scope || !e.personId || scope.people.has(e.personId))); }));

  app.post("/api/notify/expiry-digest", guard, can("compliance.expiry"), wrap(async (req, res) => {
    const list = await expiries(30);
    let sent = 0;
    if (req.user.employeeId && list.length) {
      await notifyPerson(req.user.employeeId, "Documents expiring soon", `${list.length} item(s) expire within 30 days or already have:\n` + list.slice(0, 15).map((e) => `• ${e.who}: ${e.what} - ${e.days < 0 ? `expired ${-e.days} day(s) ago` : `in ${e.days} day(s)`}`).join("\n"), "Expiry digest");
      sent++;
    }
    if (req.body?.toStaff) {
      const reminders = list.filter((x) => x.personId).map((e) => ({ personId: e.personId!, subject: `${e.what} expiring`, body: `Your ${e.what.toLowerCase()} ${e.days < 0 ? "has expired" : `expires in ${e.days} day(s)`} (${e.date}). Please renew it and give the new copy to your supervisor.`, kind: "Expiry reminder" }));
      await notifyPeople(reminders);
      sent += reminders.length;
    }
    await audit(req.user, "Sent expiry alerts", "outbox", null, `${sent} message group(s)`);
    res.json({ sent, items: list.length });
  }));

  // A payment reminder to a client's phone (WhatsApp / SMS) and email. Remembers when, so nobody is chased twice in a day by mistake.
  app.post("/api/notify/collection-reminder", guard, can("billing.collections"), wrap(async (req, res) => {
    const [c] = await sql`select id, data from erp_records where id = ${String(req.body?.customerId ?? "")} and collection = 'customers'`;
    if (!c || !allowedCompany(req.user, c.data)) throw new Refused("Client not found.", 404);
    const amount = Math.max(0, Math.round(Number(req.body?.amount) || 0));
    const late = Math.max(0, Math.round(Number(req.body?.oldestDays) || 0));
    if (!amount) throw new Refused("Nothing is overdue for this client.");
    const today = new Date().toISOString().slice(0, 10);
    if (c.data.lastReminderAt === today) throw new Refused("A reminder was already sent to this client today.", 409);
    const subject = `Payment reminder: ₹${amount.toLocaleString("en-IN")} overdue`;
    const body = `Dear ${c.data.contact || c.data.name},\n\nOur records show ₹${amount.toLocaleString("en-IN")} overdue on your account${late ? ` (oldest bill ${late} days past its due date)` : ""}. Please arrange the payment, or tell us if it has already been made so we can match it.\n\nThank you.`;
    const channel: Channel = process.env.NOTIFY_PHONE_CHANNEL === "SMS" ? "SMS" : "WhatsApp";
    const to: string[] = [];
    const phone = phoneOf(c.data.phone), email = String(c.data.email ?? "").trim();
    const base = { subject, body, personName: String(c.data.name), kind: "Payment reminder", company: c.data.company };
    if (phone) { await sendMessage({ ...base, channel, to: phone }); to.push(channel); }
    if (email) { await sendMessage({ ...base, channel: "Email", to: email }); to.push("Email"); }
    if (to.length) await sql`update erp_records set data = data || ${sql.json({ lastReminderAt: today } as any)}, updated_at = now() where id = ${c.id}`;
    await audit(req.user, "Sent payment reminder", "customers", c.id, `${c.data.name}: ₹${amount} overdue${to.length ? ` via ${to.join(" + ")}` : " (no contact details)"}`);
    res.json({ sent: to.length, to });
  }));

  app.post("/api/notify/slips", guard, can("payroll.salary"), wrap(async (req, res) => {
    const month = String(req.body?.month ?? "");
    if (!isMonth(month)) throw new Refused("Choose a month.");
    const rows = await sql`select data->>'employeeId' as id from erp_records where collection = 'attendance' and data->>'month' = ${month}`;
    const slips = rows.filter((r) => r.id).map((r) => ({ personId: r.id as string, subject: `Salary slip ${month}`, body: `Your salary slip for ${month} is ready. Open Employee Services > My Pay & Documents to see and print it.`, kind: "Salary slip" }));
    await notifyPeople(slips);
    const n = slips.length;
    await audit(req.user, "Sent salary slip notices", "outbox", null, `${n} employee(s) for ${month}`);
    res.json({ sent: n });
  }));
}
