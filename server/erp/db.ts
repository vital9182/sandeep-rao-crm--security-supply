// The demo has its own settings file, so it can never touch the CRM's database.
import dotenv from "dotenv";
import { randomBytes, scryptSync, timingSafeEqual } from "crypto";
import postgres from "postgres";
import { SUPABASE_CA } from "../../db/supabaseCa.js";
import { NUMBERED } from "../../shared/erp/modules.js";

dotenv.config({ path: ".env.demo.local", override: true });

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is missing: create .env.demo.local (see DEMO.md)");

export const sql = postgres(url, { ssl: { ca: SUPABASE_CA, rejectUnauthorized: true }, max: process.env.VERCEL ? 2 : 8, idle_timeout: process.env.VERCEL ? 20 : 300, prepare: !process.env.VERCEL, /* the transaction pooler (port 6543) cannot keep prepared statements */ connect_timeout: 15, onnotice: () => {} });

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 32).toString("hex")}`;
}

export function checkPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  return timingSafeEqual(Buffer.from(hash, "hex"), scryptSync(password, salt, 32));
}

export async function nextNumber(collection: string, db: any = sql): Promise<string> {
  const prefix = collection === "requests" ? "REQ" : NUMBERED[collection].prefix;
  const [row] = await db`insert into erp_counters (name, value) values (${collection}, 1)
    on conflict (name) do update set value = erp_counters.value + 1 returning value`;
  return `${prefix}-${String(row.value).padStart(4, "0")}`;
}
