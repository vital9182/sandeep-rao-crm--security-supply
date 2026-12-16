import { createHmac, timingSafeEqual } from "crypto";
import { inScope, redact, scopeOf } from "./scope.js";
import type { Express, NextFunction, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { sql, checkPassword, hashPassword, nextNumber } from "./db.js";
import { saveFile, createDownloadUrl, isUploadBucket, isValidStoredName } from "../lib/fileStorage.js";
import { ALL_SCREEN_KEYS, BUSINESS_SCREEN_KEYS, COLLECTIONS, NUMBERED, collectionAccess, selfScreenKeys } from "../../shared/erp/modules.js";
import { registerWorkRoutes } from "./work.js";
import { registerAssistant } from "./assistant.js";
import { registerVoice } from "./voice.js";
import { registerAi } from "./ai.js";
import { assertUnlocked, audit, beforeWrite, describe, diff, registerExtras } from "./extras.js";

type User = { id: string; userId: string; name: string; isAdmin: boolean; active: boolean; access: string[]; companies: string[]; employeeId: string | null };
type Req = Request & { user?: any };

const COOKIE = "demo_session";
const DAY = 86_400_000;
const sign = (v: string) => createHmac("sha256", process.env.SESSION_SECRET || "demo").update(v).digest("base64url");

function setSession(res: Response, id: string) {
  const value = `${id}.${Date.now() + 7 * DAY}`;
  res.cookie(COOKIE, `${value}.${sign(value)}`, { httpOnly: true, sameSite: "lax", secure: !!process.env.VERCEL, maxAge: 7 * DAY });
}

function sessionId(req: Request) {
  const raw = req.headers.cookie?.split("; ").find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const [id, exp, mac] = decodeURIComponent(raw ?? "").split(".");
  if (!mac || Number(exp) < Date.now()) return null;
  const good = sign(`${id}.${exp}`);
  return mac.length === good.length && timingSafeEqual(Buffer.from(mac), Buffer.from(good)) ? id : null;
}

/** Business screens are granted by the administrator; self-service screens follow the organisation chart. */
async function asUser(r: any): Promise<User> {
  const [p] = r.employee_id ? await sql`select data->>'division' as division, exists(select 1 from erp_records e where e.collection = 'employees' and e.data->>'reportsTo' = ${String(r.employee_id)}) as manager
    from erp_records where id = ${r.employee_id}` : [];
  const self = selfScreenKeys({ manager: !!p?.manager, hr: p?.division === "HR & Admin", admin: r.is_admin });
  return {
    id: r.id, userId: r.user_id, name: r.name, isAdmin: r.is_admin, active: r.active, employeeId: r.employee_id,
    access: r.is_admin ? ALL_SCREEN_KEYS : [...self, ...r.access], companies: r.companies,
  };
}

const wrap = (fn: (req: Req, res: Response) => Promise<unknown>) => (req: Req, res: Response, next: NextFunction) => fn(req, res).catch(next);

/** A page makes several calls at once: the signed-in user is remembered for 15 seconds so each call does not repeat two database round trips. */
const seen = new Map<string, { user: User; until: number }>();

/** Signed in and still active (deactivating a user takes effect on their next request). */
const auth = wrap(async (req, res) => {
  const id = sessionId(req);
  const hit = id ? seen.get(id) : undefined;
  if (hit && hit.until > Date.now()) { req.user = hit.user; (req as any).next(); return; }
  const [row] = id ? await sql`select * from erp_users where id = ${id}` : [];
  if (!row || !row.active) { if (id) seen.delete(id); res.status(401).json({ message: "Please sign in." }); return; }
  req.user = await asUser(row);
  seen.set(id!, { user: req.user, until: Date.now() + 15_000 });
  (req as any).next();
});
const guard = (req: Req, res: Response, next: NextFunction) => { (req as any).next = next; auth(req, res, next); };

const allowedCompany = (user: User, data: any) => user.isAdmin || !data.company || user.companies.includes(data.company);
const row = (r: any) => ({ ...r.data, id: r.id, createdAt: r.created_at });

/** Records that belong to a client, site or employee inherit its company, so company access covers them. */
async function withCompany(data: any) {
  if (data.company) return data;
  const parent = data.customerId || data.siteId || data.employeeId || data.billId;
  if (!parent) return data;
  const [p] = await sql`select data->>'company' as company from erp_records where id = ${parent}`;
  return p?.company ? { ...data, company: p.company } : data;
}

export async function insert(collection: string, input: any, db: any = sql) {
  const { id: _i, createdAt: _c, ...data } = input;
  const numbered = NUMBERED[collection];
  if (numbered && !data[numbered.field]) data[numbered.field] = await nextNumber(collection, db);
  const [r] = await db`insert into erp_records (collection, data) values (${collection}, ${db.json(await withCompany(data))}) returning *`;
  return row(r);
}

export function registerDemoRoutes(app: Express) {
  const limiter = rateLimit({ windowMs: 15 * 60_000, limit: 60, standardHeaders: true, legacyHeaders: false });

  app.post("/api/login", limiter, wrap(async (req, res) => {
    const { userId, password } = req.body ?? {};
    const [u] = await sql`select * from erp_users where lower(user_id) = lower(${String(userId ?? "")})`;
    if (!u || !checkPassword(String(password ?? ""), u.password_hash)) return res.status(401).json({ message: "Wrong user ID or password." });
    if (!u.active) return res.status(403).json({ message: "This account is deactivated. Ask your administrator." });
    setSession(res, u.id);
    res.json(await asUser(u));
  }));
  app.post("/api/logout", (_req, res) => { res.clearCookie(COOKIE); res.status(204).end(); });
  app.get("/api/me", guard, (req: Req, res) => res.json(req.user));

  // Website enquiry form (no sign-in)
  app.post("/api/public/enquiry", limiter, wrap(async (req, res) => {
    const text = (k: string, max = 200) => String(req.body?.[k] ?? "").trim().slice(0, max);
    if (!text("name") || !text("phone")) return res.status(400).json({ message: "Name and phone are required." });
    await insert("enquiries", { name: text("name"), organisation: text("organisation"), phone: text("phone", 20), email: text("email"), city: text("city"), requirement: text("requirement", 1000), source: "Website", status: "New" });
    res.json({ ok: true });
  }));

  // ---- Records ----
  app.get("/api/data", guard, wrap(async (req, res) => {
    const { read } = collectionAccess(req.user.access);
    const names = String(req.query.c ?? "").split(",").filter((c) => read.has(c));
    const rows = names.length ? await sql`select * from erp_records where collection in ${sql(names)} order by created_at, id` : [];
    const out: Record<string, any[]> = Object.fromEntries(names.map((n) => [n, []]));
    const scope = await scopeOf(req.user);
    for (const r of rows) if (allowedCompany(req.user, r.data) && inScope(scope, r.collection, r.data, r.id)) out[r.collection].push(redact(req.user, r.collection, row(r)));
    res.json(out);
  }));

  const canWrite = (req: Req, res: Response, next: NextFunction) => {
    const c = String(req.params.collection);
    if (!COLLECTIONS.includes(c) || !collectionAccess(req.user.access).write.has(c)) return res.status(403).json({ message: "You do not have access to change this." });
    next();
  };

  app.post("/api/data/:collection", guard, canWrite, wrap(async (req, res) => {
    const data = await withCompany(req.body ?? {});
    if (req.params.collection === "duty" && req.user.employeeId) {
      const [self] = await sql`select data->>'designation' as designation from erp_records where id = ${req.user.employeeId}`;
      if (self?.designation === "Field Officer") data.employeeId = req.user.employeeId;
    }
    if (!allowedCompany(req.user, data)) return res.status(403).json({ message: "You do not have access to this company." });
    if (!inScope(await scopeOf(req.user), String(req.params.collection), data)) return res.status(403).json({ message: "You can only work within your own branch." });
    await assertUnlocked(req.params.collection, data);
    const saved = await insert(req.params.collection, await beforeWrite("create", req.params.collection, data, req.user));
    await audit(req.user, "Created", req.params.collection, saved.id, await describe(saved));
    res.json(saved);
  }));

  app.put("/api/data/:collection/:id", guard, canWrite, wrap(async (req, res) => {
    const { id: _i, createdAt: _c, ...patch } = req.body ?? {};
    const [old] = await sql`select * from erp_records where id = ${req.params.id} and collection = ${req.params.collection}`;
    if (!old) return res.status(404).json({ message: "Record not found." });
    if (!allowedCompany(req.user, old.data) || !allowedCompany(req.user, { ...old.data, ...patch })) return res.status(403).json({ message: "You do not have access to this company." });
    const scope = await scopeOf(req.user);
    if (!inScope(scope, old.collection, old.data, old.id) || !inScope(scope, old.collection, { ...old.data, ...patch }, old.id)) return res.status(403).json({ message: "You can only work within your own branch." });
    await assertUnlocked(req.params.collection, old.data);
    await assertUnlocked(req.params.collection, { ...old.data, ...patch });
    const [r] = await sql`update erp_records set data = data || ${sql.json(patch)}, updated_at = now() where id = ${old.id} returning *`;
    const changes = diff(old.data, patch);
    if (changes.length) await audit(req.user, "Changed", req.params.collection, old.id, await describe({ ...old.data, ...patch }), changes);
    res.json(row(r));
  }));

  app.delete("/api/data/:collection/:id", guard, canWrite, wrap(async (req, res) => {
    const [old] = await sql`select * from erp_records where id = ${req.params.id} and collection = ${req.params.collection}`;
    if (!old) return res.status(404).json({ message: "Record not found." });
    if (!allowedCompany(req.user, old.data)) return res.status(403).json({ message: "You do not have access to this company." });
    if (!inScope(await scopeOf(req.user), old.collection, old.data, old.id)) return res.status(403).json({ message: "You can only work within your own branch." });
    await assertUnlocked(req.params.collection, old.data);
    await beforeWrite("delete", req.params.collection, old.data, req.user);
    await sql`delete from erp_records where id = ${old.id}`;
    await audit(req.user, "Deleted", req.params.collection, old.id, await describe(old.data));
    res.status(204).end();
  }));

  // Approve / reject / send back a candidate. Approval creates the employee (with code) in one step.
  app.post("/api/candidates/:id/decide", guard, wrap(async (req, res) => {
    if (!req.user.access.includes("recruitment.approvals")) return res.status(403).json({ message: "You cannot approve candidates." });
    const { decision, note } = req.body ?? {};
    if (!["Approved", "Rejected", "Sent back"].includes(decision)) return res.status(400).json({ message: "Unknown decision." });
    const result = await sql.begin(async (tx) => {
      const [c] = await tx`select * from erp_records where id = ${req.params.id} and collection = 'candidates' for update`;
      if (!c || !allowedCompany(req.user, c.data)) return null;
      if (c.data.status === "Approved") return { code: c.data.empCode };
      let code: string | undefined;
      if (decision === "Approved") {
        const { status: _s, note: _n, expectedSalary: _e, empCode: _ec, code: _c, ...person } = c.data;
        const [peer] = await tx`select data->>'reportsTo' as "reportsTo", data->>'branch' as branch from erp_records where collection = 'employees' and data->>'siteId' = ${person.siteId ?? ""} and data->>'division' = 'Operations' and data->>'reportsTo' is not null limit 1`;
        const employee = await insert("employees", { ...person, division: "Operations", branch: peer?.branch, reportsTo: peer?.reportsTo, status: "Active", doj: new Date().toISOString().slice(0, 10), policeStatus: "Pending", candidateId: c.id }, tx);
        code = employee.code;
      }
      await tx`update erp_records set data = data || ${tx.json({ status: decision, note: String(note ?? ""), ...(code ? { empCode: code } : {}) })}, updated_at = now() where id = ${c.id}`;
      return { code };
    });
    if (!result) return res.status(404).json({ message: "Candidate not found." });
    await audit(req.user, `Candidate ${String(decision).toLowerCase()}`, "candidates", req.params.id, result.code ? `Employee code ${result.code}` : String(note ?? ""));
    res.json(result);
  }));

  // ---- Files (private Supabase storage) ----
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
  app.post("/api/upload", guard, upload.single("file"), wrap(async (req, res) => {
    const file = (req as any).file;
    if (!file || !/^(image\/(png|jpeg|webp)|application\/pdf)$/.test(file.mimetype)) return res.status(400).json({ message: "Upload a photo (JPG/PNG) or a PDF, up to 5 MB." });
    const saved = await saveFile({ bucket: "attachments", fileName: file.originalname, mimeType: file.mimetype, buffer: file.buffer });
    res.json({ url: saved.publicUrl });
  }));
  app.get("/api/files/:bucket/:name", guard, wrap(async (req, res) => {
    const { bucket, name } = req.params;
    const link = isUploadBucket(bucket) && isValidStoredName(name) ? await createDownloadUrl(bucket, name, false) : null;
    if (!link) return res.status(404).json({ message: "File not found." });
    res.redirect(link);
  }));

  // ---- Users (Control Panel) ----
  const admin = (req: Req, res: Response, next: NextFunction) =>
    req.user.access.includes("control.users") ? next() : res.status(403).json({ message: "Only administrators can manage users." });

  app.get("/api/users", guard, admin, wrap(async (_req, res) => {
    res.json((await sql`select * from erp_users order by created_at`).map((u) => ({ id: u.id, userId: u.user_id, name: u.name, isAdmin: u.is_admin, active: u.active, access: u.access, companies: u.companies, employeeId: u.employee_id })));
  }));

  app.post("/api/users", guard, admin, wrap(async (req, res) => {
    const { id, userId, name, password, active, isAdmin, access, companies, employeeId } = req.body ?? {};
    if (!userId?.trim() || !name?.trim()) return res.status(400).json({ message: "Name and user ID are required." });
    if (!id && (password?.length ?? 0) < 6) return res.status(400).json({ message: "Password must be at least 6 characters." });
    if (password && password.length < 6) return res.status(400).json({ message: "Password must be at least 6 characters." });
    if (isAdmin && !req.user.isAdmin) return res.status(403).json({ message: "Only an administrator can create another administrator." });
    if (id === req.user.id && (active === false || isAdmin === false && req.user.isAdmin)) return res.status(400).json({ message: "You cannot deactivate or demote yourself." });
    const values = {
      user_id: userId.trim(), name: name.trim(), active: active !== false, is_admin: !!isAdmin,
      access: sql.json((access ?? []).filter((a: string) => BUSINESS_SCREEN_KEYS.includes(a))), companies: sql.json(companies ?? []), employee_id: employeeId || null,
      ...(password ? { password_hash: hashPassword(password) } : {}),
    };
    try {
      seen.clear();
      const [u] = id ? await sql`update erp_users set ${sql(values as any)} where id = ${id} returning *`
        : await sql`insert into erp_users ${sql(values as any)} returning *`;
      await audit(req.user, id ? "Changed user" : "Created user", "users", u.id, `${values.user_id} (${(access ?? []).length} screens${values.active ? "" : ", deactivated"}${password ? ", password set" : ""})`);
      res.json({ id: u.id });
    } catch (e: any) {
      if (e.code === "23505") return res.status(400).json({ message: "That user ID is already taken." });
      throw e;
    }
  }));

  registerExtras(app, { guard, insert, allowedCompany });
  registerWorkRoutes(app, guard);
  registerAssistant(app, guard);
  registerVoice(app, guard);
  registerAi(app, guard);

  app.use("/api", (req, res) => res.status(404).json({ message: "Not found" }));
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err?.refused) return res.status(err.status ?? 400).json({ message: err.message });
    console.error(err);
    res.status(500).json({ message: "Something went wrong. Please try again." });
  });
}
