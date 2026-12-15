// Lead Desk: the Sales team's calling workspace (one lead at a time, a dated history for every touch).
// Everything here is plain code with no database, so it can be tested exactly.
import { z } from "zod";
import { addDays, istDate } from "./istDate";

/**
 * The journey of a lead, in order. A stage says WHERE the lead is; the "next step" says what the next contact is FOR.
 * ("Follow Up" is not a stage: it is a reason to call. It used to be one, which made the pipeline hard to read.)
 */
export const DESK_STATUSES = ["New", "Trying to Connect", "Interested", "Demo Booked", "Demo Done", "Won", "Not Interested"] as const;
export type DeskStatus = (typeof DESK_STATUSES)[number];
export const STAGE_HELP: Record<DeskStatus, string> = {
  New: "Fresh lead. Nobody has called yet.",
  "Trying to Connect": "We called or messaged, but have not had a real conversation yet.",
  Interested: "We spoke and they showed interest. Next: get them to a demo.",
  "Demo Booked": "A demo has a fixed date and time. Next: make sure it happens.",
  "Demo Done": "The demo happened. Next: get a decision and close.",
  Won: "Became a customer.",
  "Not Interested": "Closed. No more calls.",
};
/** What the next contact is FOR, by stage. Everyone picks from the same short list, so the whole team reads the same words. */
export const NEXT_STEPS: Record<string, string[]> = {
  New: ["Make the first call"],
  "Trying to Connect": ["Call again", "Send WhatsApp and wait for a reply"],
  Interested: ["Share details or price on WhatsApp", "Get them to book a demo", "Call back at the time they asked"],
  "Demo Booked": ["Confirm the demo before it starts", "Reschedule the demo"],
  "Demo Done": ["Ask for their decision", "Send the proposal or price", "Answer their doubts", "Close: sign-up and payment"],
};
export const nextStepsFor = (status: string): string[] => NEXT_STEPS[status] ?? [];
export function defaultNextStep(status: string, outcome: string | null): string {
  if (status === "Interested" && outcome === "Call back") return "Call back at the time they asked";
  return nextStepsFor(status)[status === "Interested" ? 1 : 0] ?? "";
}
/** A demo is given by one of these two people only. */
export const isDemoHost = (u: { firstName?: string | null; lastName?: string | null } | null | undefined) => {
  const f = (u?.firstName || "").trim().toLowerCase(), l = (u?.lastName || "").trim().toLowerCase();
  return f.startsWith("vital") || f.startsWith("sonia") || (f === "kunal" && l === "mishra");
};
/** Calls that did not reach the person. Several in a row = "not lifting". */
export const NOT_CONNECTED = ["No answer", "Busy", "Switched off", "Not reachable", "Call cut"];
export const NOT_LIFTING_AFTER = 3;
export const CLOSED_STATUSES: DeskStatus[] = ["Won", "Not Interested"];
export const isClosed = (s: string | null | undefined) => CLOSED_STATUSES.includes(s as DeskStatus);
export const DESK_TEMPS = ["Hot", "Warm", "Cold"] as const;
export type DeskTemp = (typeof DESK_TEMPS)[number];
export const DESK_OUTCOMES = ["Connected", "No answer", "Busy", "Switched off", "Not reachable", "Call cut", "Wrong number", "Call back"] as const;
export type DeskOutcome = (typeof DESK_OUTCOMES)[number];
export const DESK_KINDS = ["call", "whatsapp", "demo", "note"] as const;
export type DeskKind = (typeof DESK_KINDS)[number];
export const KIND_LABELS: Record<string, string> = { call: "Call", whatsapp: "WhatsApp", demo: "Demo", note: "Note", import: "Earlier note", assign: "Assigned" };
export const DESK_SOURCES = ["Meta", "Instant Form", "Voice Agent", "Bulk Message", "WhatsApp", "Form Leads", "Referral", "Other"] as const;

/** A touch (call, WhatsApp, demo or note) counts toward the lead's frequency; imported history does not. */
/** Earlier notes from a sheet and "assigned to" entries are history, not work done. */
export const countsAsTouch = (kind: string) => kind !== "import" && kind !== "assign";

// ---------- cleaning values ----------

/** The number people dial, as one comparable key: digits only, India's +91 / 0 prefix removed. */
export function phoneKey(raw: unknown): string | null {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  else if (d.length === 13 && d.startsWith("091")) d = d.slice(3);
  return d.length >= 8 && d.length <= 15 ? d : null;
}

const key = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const MAP = <T extends string>(pairs: Record<string, T>) => (v: unknown): T | null => pairs[key(v)] ?? null;

export const normTemp = MAP<DeskTemp>({ hot: "Hot", warm: "Warm", cold: "Cold" });
export const normOutcome = MAP<DeskOutcome>({
  connected: "Connected", noanswer: "No answer", ringing: "No answer", ringingnoanswer: "No answer", busy: "Busy",
  switchedoff: "Switched off", switchoff: "Switched off", notreachable: "Not reachable", notconnected: "Not reachable",
  incomingcallisnotavailable: "Not reachable", callcut: "Call cut", wrongno: "Wrong number", wrongnumber: "Wrong number", callback: "Call back",
});
const STATUS_MAP = MAP<DeskStatus>({
  new: "New", tryingtoconnect: "Trying to Connect", followup: "Interested", interested: "Interested", demobooked: "Demo Booked", demobook: "Demo Booked", demodone: "Demo Done",
  won: "Won", converted: "Won", notinterested: "Not Interested", notintrested: "Not Interested", explained: "Interested", callback: "Interested",
});
/** A status as typed in a sheet; a blank one is "Trying to Connect" if the lead was already called, else "New". */
export const normStatus = (v: unknown, calls = 0): DeskStatus => STATUS_MAP(v) ?? (calls > 0 ? "Trying to Connect" : "New");
const SOURCE_MAP: Record<string, string> = { meta: "Meta", instantform: "Instant Form", voiceagent: "Voice Agent", bulkmessage: "Bulk Message", whatsapp: "WhatsApp", formleads: "Form Leads", anantsir: "Referral", referral: "Referral" };
export const normSource = (v: unknown): string => { const s = String(v ?? "").trim(); return !s ? "Other" : SOURCE_MAP[key(s)] ?? (key(s) === "toconfirm" ? "Other" : s); };

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const ymd = (y: number, m: number, d: number) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null);
/** "27-Oct-26", "4-Dec-2026", "28/11/26" (day first, as in India), an Excel date, or YYYY-MM-DD -> YYYY-MM-DD. */
export function parseDate(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return ymd(v.getFullYear(), v.getMonth() + 1, v.getDate());
  const s = String(v ?? "").trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-\/ ]([A-Za-z]{3,9})[-\/ ,]*(\d{2,4})$/);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()]) return ymd(m[3].length === 2 ? 2000 + +m[3] : +m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]);
  m = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})$/);
  if (m) return ymd(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  return null;
}

/**
 * Long remarks chain several attempts: "ringing / busy 3/12/26, what's kr do 4/12/26". They become separate dated entries.
 * A typed date ends its entry (the date says when it happened); text without a date takes `fallback`.
 */
export function splitHistory(remarks: unknown, fallback: string): { date: string; note: string }[] {
  const text = String(remarks ?? "").replace(/\r/g, "").trim();
  if (!text) return [];
  const clean = (s: string) => s.replace(/^[\s,;\/\-]+|[\s,;\/\-]+$/g, "").replace(/\s+/g, " ").trim();
  const dateRe = /\b(\d{1,2})\/(\d{1,2})\/(\d{2})(?!\d)/g;
  const out: { date: string; note: string }[] = [];
  let last = 0, m: RegExpExecArray | null, any = false;
  while ((m = dateRe.exec(text))) {
    any = true;
    const note = clean(text.slice(last, m.index));
    const date = ymd(2000 + +m[3], +m[2], +m[1]) ?? fallback;
    if (note) out.push({ date, note });
    last = m.index + m[0].length;
  }
  const tail = clean(text.slice(last));
  if (!any) {
    for (const part of text.split(/\s+\/\s+|\n+/)) { const n = clean(part); if (n) out.push({ date: fallback, note: n }); }
    return out;
  }
  if (tail) out.push({ date: fallback, note: tail });
  return out;
}

// ---------- reading a sheet (Excel, CSV or pasted from Google Sheets) ----------

/** CSV or tab-separated text (quotes, doubled quotes and line breaks inside cells handled) -> rows. */
export function parseDelimited(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const sep = firstLine.includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"' && cell === "") q = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && src[i + 1] === "\n") i++; row.push(cell); cell = ""; rows.push(row); row = []; }
    else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export type SheetField = "receivedOn" | "owner" | "source" | "name" | "phone" | "status" | "temperature" | "stage" | "remarks" | "callingDate" | "callResult" | "frequency" | "lastCallDate" | "nextFollowUp" | "followUpTime" | "nextAction" | "company" | "altPhone" | "email" | "formAnswers" | "campaign" | "earlierAgent";
const HEADER_FIELDS: [RegExp, SheetField][] = [
  [/^(lead )?date( received)?$|^received( on)?$/, "receivedOn"], [/^source$/, "source"], [/^(phone|mobile|contact)( no| number)?$/, "phone"],
  [/^status$/, "status"], [/^temp(erature)?$/, "temperature"], [/^lead ?stage$|^stage$/, "stage"], [/^remarks?$|^notes?$|^comments?$/, "remarks"],
  [/^calling date$/, "callingDate"], [/^call result$|^outcome$/, "callResult"], [/^freq(uency)?( \(calls made\))?$|^calls made$/, "frequency"],
  [/^last call( date)?$/, "lastCallDate"], [/^next follow-?up( date)?$/, "nextFollowUp"], [/^follow-?up time$/, "followUpTime"], [/^next action$/, "nextAction"],
  [/^(business|company)( \/ company| \/ business)?$|^business \/ company$/, "company"], [/^alt(ernate)? (phone|mobile)( no)?$/, "altPhone"], [/^e-?mail( id)?$/, "email"],
  [/^form answers?$/, "formAnswers"], [/^(ad|campaign)( \/ (campaign|ad))?$|^ad \/ campaign$/, "campaign"], [/^earlier agent$|^previous agent$/, "earlierAgent"],
];

/** Which column holds what. A sheet with two "Name" columns has the owner first and the lead's name second (as yours does). */
export function mapColumns(headers: string[]): Partial<Record<SheetField, number[]>> {
  const out: Partial<Record<SheetField, number[]>> = {};
  const add = (f: SheetField, i: number) => (out[f] = [...(out[f] ?? []), i]);
  const names: number[] = [];
  headers.forEach((raw, i) => {
    const h = String(raw ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    if (i === 0 && h === "") return add("receivedOn", i); // a nameless first column holds the date
    if (/^(lead )?name$|^full name$|^customer( name)?$/.test(h)) return void names.push(i);
    if (/^(agent|owner|assigned to|caller)$/.test(h)) return add("owner", i);
    for (const [re, f] of HEADER_FIELDS) if (re.test(h)) return add(f, i);
  });
  if (names.length >= 2) { add("owner", names[0]); add("name", names[1]); } else if (names.length === 1) add("name", names[0]);
  return out;
}

export type ParsedLead = {
  rowNo: number; name: string; phone: string; phoneKey: string | null; altPhone: string | null; email: string | null; company: string | null;
  source: string; campaign: string | null; formAnswers: string | null; receivedOn: string | null; ownerName: string | null;
  status: DeskStatus; temperature: DeskTemp | null; nextFollowUpOn: string | null; nextAction: string | null; frequency: number;
  lastCallOn: string | null; lastOutcome: DeskOutcome | null; history: { date: string; note: string }[]; problems: string[];
};

/** A whole sheet (first row = headers) -> clean leads. Rows with no phone number are kept with a problem so they can be reported. */
export function sheetToLeads(table: string[][]): { leads: ParsedLead[]; blank: number; unknownColumns: string[] } {
  const headers = (table[0] ?? []).map((h) => String(h ?? ""));
  const cols = mapColumns(headers);
  const known = new Set(Object.values(cols).flat());
  const get = (r: unknown[], f: SheetField, i = 0) => { const c = cols[f]?.[i]; return c === undefined ? "" : r[c]; };
  const text = (v: unknown) => (v instanceof Date ? "" : String(v ?? "").trim());
  const leads: ParsedLead[] = [];
  let blank = 0;
  table.slice(1).forEach((r, idx) => {
    if (!r || !r.some((c) => text(c))) { blank++; return; }
    const phoneRaw = text(get(r, "phone"));
    const problems: string[] = [];
    const k = phoneKey(phoneRaw);
    if (!k) problems.push(phoneRaw ? "Phone number does not look right" : "No phone number");
    const received = parseDate(get(r, "receivedOn"));
    const calling = parseDate(get(r, "callingDate"));
    const lastCall = parseDate(get(r, "lastCallDate"));
    const fallback = calling ?? lastCall ?? received ?? istDate();
    const freqRaw = Number(String(get(r, "frequency")).replace(/\D/g, ""));
    const frequency = Number.isFinite(freqRaw) && freqRaw > 0 ? freqRaw : 0;
    const remarkTexts = [get(r, "remarks", 0), get(r, "remarks", 1)].map(text).filter(Boolean);
    const history = remarkTexts.flatMap((t) => splitHistory(t, fallback));
    const lastOutcome = normOutcome(get(r, "callResult")) ?? normOutcome(get(r, "stage"));
    const next = parseDate(get(r, "nextFollowUp"));
    leads.push({
      rowNo: idx + 2,
      name: text(get(r, "name")) || "(No name)",
      phone: phoneRaw, phoneKey: k, altPhone: text(get(r, "altPhone")) || null, email: text(get(r, "email")) || null, company: text(get(r, "company")) || null,
      source: normSource(text(get(r, "source"))), campaign: text(get(r, "campaign")) || null, formAnswers: text(get(r, "formAnswers")) || null,
      receivedOn: received, ownerName: text(get(r, "owner")) || null,
      status: normStatus(text(get(r, "status")), frequency || history.length),
      temperature: normTemp(text(get(r, "temperature"))), nextFollowUpOn: next, nextAction: text(get(r, "nextAction")) || null,
      frequency, lastCallOn: lastCall ?? calling, lastOutcome, history, problems,
    });
  });
  const unknownColumns = headers.map((h, i) => (!known.has(i) && h.trim() ? h.trim() : "")).filter(Boolean);
  return { leads, blank, unknownColumns };
}

// ---------- the desk screens ----------

export type DeskLeadRow = {
  id: string; name: string; phone: string; company?: string | null; source: string; status: string; temperature: string | null;
  ownerId: string | null; ownerName: string | null; frequency: number; connectedCount?: number; lastTouchAt: string | null; lastOutcome?: string | null;
  nextFollowUpAt: string | null; receivedOn: string | null; createdAt?: string;
  demoAt?: string | null; demoByName?: string | null; nextStep?: string | null; attemptsSinceConnect?: number;
};
export type DeskActivityRow = { id?: string; leadId: string; userId: string | null; userName: string; at: string; kind: string; outcome: string | null; statusAfter: string | null; note?: string | null; nextFollowUpAt?: string | null };

const t = (d: string | Date | null | undefined) => (d ? new Date(d).getTime() : NaN);
export const endOfIstDay = (now: number) => new Date(`${istDate(now)}T23:59:59+05:30`).getTime();

export const RANK = { DEMO_RESULT: 0, DEMO_TODAY: 1, OVERDUE: 2, LATER_TODAY: 3, NEVER: 4, WAITING: 5, CLOSED: 9 } as const;
/**
 * Where a lead sits in the calling list:
 * 0 a demo time has passed and nobody logged the result · 1 a demo is today · 2 a follow-up is overdue
 * 3 a follow-up is later today · 4 never contacted · 5 waiting for a later date · 9 closed (not in the list).
 */
export function queueRank(l: DeskLeadRow, now = Date.now()): number {
  if (isClosed(l.status)) return RANK.CLOSED;
  const demo = t(l.demoAt);
  if (l.status === "Demo Booked" && Number.isFinite(demo)) {
    if (demo <= now) return RANK.DEMO_RESULT;
    if (demo <= endOfIstDay(now)) return RANK.DEMO_TODAY;
  }
  const due = t(l.nextFollowUpAt);
  if (Number.isFinite(due) && due <= now) return RANK.OVERDUE;
  if (Number.isFinite(due) && due <= endOfIstDay(now)) return RANK.LATER_TODAY;
  if (!l.frequency) return RANK.NEVER;
  return RANK.WAITING;
}
/** The order a caller works through: demos first (by time), then overdue (oldest first), later today, never contacted, the rest. */
export function sortQueue<T extends DeskLeadRow>(leads: T[], now = Date.now()): T[] {
  const due = (l: T) => (Number.isFinite(t(l.nextFollowUpAt)) ? t(l.nextFollowUpAt) : Infinity);
  const demo = (l: T) => (Number.isFinite(t(l.demoAt)) ? t(l.demoAt) : Infinity);
  return [...leads].sort((a, b) => {
    const ra = queueRank(a, now), rb = queueRank(b, now);
    if (ra !== rb) return ra - rb;
    if (ra === RANK.NEVER) return (b.receivedOn ?? "").localeCompare(a.receivedOn ?? "") || a.name.localeCompare(b.name);
    if (ra <= RANK.DEMO_TODAY) return demo(a) - demo(b) || a.name.localeCompare(b.name);
    return due(a) - due(b) || a.name.localeCompare(b.name);
  });
}
/** Needs attention right now: a demo today or just finished, an overdue follow-up, or never called. (Calls planned for later today are not "now".) */
export const isDueNow = (l: DeskLeadRow, now = Date.now()) => [RANK.DEMO_RESULT, RANK.DEMO_TODAY, RANK.OVERDUE, RANK.NEVER].includes(queueRank(l, now) as any);
/** Everything on today's plan: the above plus calls planned for later today. */
export const isOnToday = (l: DeskLeadRow, now = Date.now()) => queueRank(l, now) <= RANK.NEVER;
/** Called several times in a row without getting through. */
export const isNotLifting = (l: DeskLeadRow) => !isClosed(l.status) && (l.attemptsSinceConnect ?? 0) >= NOT_LIFTING_AFTER;

export const STALE_DAYS = 3;
export type DeskOverview = {
  open: number; funnel: { status: string; count: number }[]; temps: { temp: string; count: number }[];
  overdue: number; dueToday: number; neverContacted: number; stale: DeskLeadRow[]; hotUntouched: DeskLeadRow[]; overdueList: DeskLeadRow[];
  /** Demos: result still to be logged, today, tomorrow, and "booked" leads that have no time yet. */
  demos: { resultPending: DeskLeadRow[]; today: DeskLeadRow[]; tomorrow: DeskLeadRow[]; noTime: DeskLeadRow[] };
  /** Open leads called several times in a row without getting through. */
  notLifting: DeskLeadRow[];
  /** One line of "what needs doing" per stage, in plain words. */
  stageNotes: Record<string, string>;
  perPerson: { userId: string | null; userName: string; leads: number; touches: number; calls: number; connected: number; demosBooked: number; overdue: number; lastAt: string | null;
    /** Everything else they did in the period, so nothing is hidden behind the one "touches" number. */
    whatsapp: number; notes: number; notReached: number; leadsWorked: number; statusMoves: number; followUpsSet: number; firstAt: string | null; untouched: number; wonCount: number; perDay: { date: string; touches: number }[] }[];
  byDay: { date: string; touches: number; connected: number }[];
  bySource: { source: string; leads: number; contacted: number; demos: number; won: number }[];
  totals: { touches: number; calls: number; connected: number; demosBooked: number; won: number };
};

/** The bird's-eye view: pipeline, who is working and how much, what is slipping. `activities` are those inside [from, to] (India dates). */
export function deskOverview(leads: DeskLeadRow[], activities: DeskActivityRow[], range: { from: string; to: string }, now = Date.now()): DeskOverview {
  const open = leads.filter((l) => !isClosed(l.status));
  const dayOf = (a: DeskActivityRow) => istDate(new Date(a.at));
  const inRange = activities.filter((a) => countsAsTouch(a.kind) && dayOf(a) >= range.from && dayOf(a) <= range.to);
  const overdueList = sortQueue(open.filter((l) => queueRank(l, now) === RANK.OVERDUE), now);
  const staleCut = now - STALE_DAYS * 86_400_000;
  const stale = open.filter((l) => l.frequency > 0 && Number.isFinite(t(l.lastTouchAt)) && t(l.lastTouchAt) < staleCut && queueRank(l, now) >= RANK.LATER_TODAY).sort((a, b) => t(a.lastTouchAt) - t(b.lastTouchAt));
  const hotUntouched = open.filter((l) => l.temperature === "Hot" && (!l.frequency || (Number.isFinite(t(l.lastTouchAt)) && t(l.lastTouchAt) < now - 2 * 86_400_000)));
  const tomorrowEnd = endOfIstDay(now + 86_400_000);
  const booked = open.filter((l) => l.status === "Demo Booked");
  const demos = {
    resultPending: booked.filter((l) => queueRank(l, now) === RANK.DEMO_RESULT).sort((a, b) => t(a.demoAt) - t(b.demoAt)),
    today: booked.filter((l) => queueRank(l, now) === RANK.DEMO_TODAY).sort((a, b) => t(a.demoAt) - t(b.demoAt)),
    tomorrow: booked.filter((l) => Number.isFinite(t(l.demoAt)) && t(l.demoAt) > endOfIstDay(now) && t(l.demoAt) <= tomorrowEnd).sort((a, b) => t(a.demoAt) - t(b.demoAt)),
    noTime: booked.filter((l) => !Number.isFinite(t(l.demoAt))),
  };
  const notLifting = open.filter(isNotLifting).sort((a, b) => (b.attemptsSinceConnect ?? 0) - (a.attemptsSinceConnect ?? 0));
  const count = (s: string) => open.filter((l) => l.status === s).length;
  const stageNotes: Record<string, string> = {
    New: `${count("New")} waiting for a first call`,
    "Trying to Connect": `${open.filter((l) => l.status === "Trying to Connect" && isNotLifting(l)).length} not lifting after ${NOT_LIFTING_AFTER}+ tries`,
    Interested: `${count("Interested")} to be moved to a demo`,
    "Demo Booked": `${demos.today.length} today · ${demos.tomorrow.length} tomorrow${demos.noTime.length ? ` · ${demos.noTime.length} without a time` : ""}${demos.resultPending.length ? ` · ${demos.resultPending.length} result missing` : ""}`,
    "Demo Done": `${count("Demo Done")} waiting for a decision`,
  };
  const people = new Map<string, DeskOverview["perPerson"][number]>();
  const person = (id: string | null, name: string) => { const k = id ?? `n:${name}`; if (!people.has(k)) people.set(k, { userId: id, userName: name, leads: 0, touches: 0, calls: 0, connected: 0, demosBooked: 0, overdue: 0, lastAt: null, whatsapp: 0, notes: 0, notReached: 0, leadsWorked: 0, statusMoves: 0, followUpsSet: 0, firstAt: null, untouched: 0, wonCount: 0, perDay: [] }); return people.get(k)!; };
  for (const l of open) { const p = person(l.ownerId, l.ownerName || "Unassigned"); p.leads++; if (queueRank(l, now) === RANK.OVERDUE) p.overdue++; }
  const worked = new Map<string, Set<string>>(), touchedLeads = new Set<string>();
  for (const a of inRange) {
    const p = person(a.userId, a.userName || "Someone");
    p.touches++; if (a.kind === "call") p.calls++; if (a.kind === "whatsapp") p.whatsapp++; if (a.kind === "note") p.notes++;
    if (a.kind === "call" && a.outcome && a.outcome !== "Connected") p.notReached++;
    if (a.outcome === "Connected") p.connected++; if (a.statusAfter === "Demo Booked") p.demosBooked++; if (a.statusAfter === "Won") p.wonCount++;
    if (a.statusAfter) p.statusMoves++; if (a.nextFollowUpAt) p.followUpsSet++;
    if (!p.lastAt || a.at > p.lastAt) p.lastAt = a.at;
    if (!p.firstAt || a.at < p.firstAt) p.firstAt = a.at;
    const key = a.userId ?? `n:${a.userName || "Someone"}`;
    if (!worked.has(key)) worked.set(key, new Set()); worked.get(key)!.add(a.leadId); touchedLeads.add(`${key}|${a.leadId}`);
  }
  for (const [k, p] of Array.from(people.entries())) {
    p.leadsWorked = worked.get(k)?.size ?? 0;
    p.untouched = open.filter((l) => (l.ownerId ?? `n:${l.ownerName || "Unassigned"}`) === k && !touchedLeads.has(`${k}|${l.id}`)).length;
    const perDay = new Map<string, number>();
    for (const a of inRange) if ((a.userId ?? `n:${a.userName || "Someone"}`) === k) perDay.set(dayOf(a), (perDay.get(dayOf(a)) ?? 0) + 1);
    for (let d = range.from, i = 0; d <= range.to && i < 400; d = addDays(d, 1), i++) p.perDay.push({ date: d, touches: perDay.get(d) ?? 0 });
  }
  const days = new Map<string, { date: string; touches: number; connected: number }>();
  for (let d = range.from, i = 0; d <= range.to && i < 400; d = addDays(d, 1), i++) days.set(d, { date: d, touches: 0, connected: 0 });
  for (const a of inRange) { const d = days.get(dayOf(a)); if (d) { d.touches++; if (a.outcome === "Connected") d.connected++; } }
  const src = new Map<string, DeskOverview["bySource"][number]>();
  for (const l of leads) {
    const s = src.get(l.source) ?? { source: l.source, leads: 0, contacted: 0, demos: 0, won: 0 };
    s.leads++; if (l.frequency > 0) s.contacted++; if (l.status === "Demo Booked" || l.status === "Demo Done" || l.status === "Won") s.demos++; if (l.status === "Won") s.won++;
    src.set(l.source, s);
  }
  return {
    open: open.length,
    funnel: DESK_STATUSES.map((status) => ({ status, count: leads.filter((l) => l.status === status).length })),
    temps: DESK_TEMPS.map((temp) => ({ temp, count: open.filter((l) => l.temperature === temp).length })),
    overdue: overdueList.length, dueToday: open.filter((l) => queueRank(l, now) === RANK.LATER_TODAY).length, neverContacted: open.filter((l) => !l.frequency).length,
    stale, hotUntouched, overdueList, demos, notLifting, stageNotes,
    perPerson: Array.from(people.values()).sort((a, b) => b.touches - a.touches || b.leads - a.leads),
    byDay: Array.from(days.values()),
    bySource: Array.from(src.values()).sort((a, b) => b.leads - a.leads),
    totals: { touches: inRange.length, calls: inRange.filter((a) => a.kind === "call").length, connected: inRange.filter((a) => a.outcome === "Connected").length, demosBooked: inRange.filter((a) => a.statusAfter === "Demo Booked").length, won: inRange.filter((a) => a.statusAfter === "Won").length },
  };
}

// ---------- what a log entry must contain ----------

const optStr = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);
export const deskActivityInputSchema = z.object({
  kind: z.enum(DESK_KINDS).default("call"),
  outcome: z.enum(DESK_OUTCOMES).nullish().transform((v) => v ?? null),
  note: optStr(4000),
  status: z.enum(DESK_STATUSES).nullish().transform((v) => v ?? null),
  temperature: z.enum(DESK_TEMPS).nullish().transform((v) => v ?? null),
  nextFollowUpAt: z.string().datetime({ offset: true }).nullish().transform((v) => v ?? null),
  nextStep: optStr(120),
  demoAt: z.string().datetime({ offset: true }).nullish().transform((v) => v ?? null),
  demoById: z.string().max(255).nullish().transform((v) => v ?? null),
}).superRefine((v, ctx) => {
  if (!v.outcome && !v.note) ctx.addIssue({ code: "custom", message: "Pick what happened or write a note", path: ["note"] });
});
export type DeskActivityInput = z.infer<typeof deskActivityInputSchema>;

export const deskLeadInputSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(200),
  phone: z.string().trim().min(1, "Enter a phone number").max(40),
  altPhone: optStr(40), email: optStr(200), company: optStr(300), source: z.string().trim().max(80).default("Other"), campaign: optStr(300), formAnswers: optStr(2000),
  temperature: z.enum(DESK_TEMPS).nullish().transform((v) => v ?? null),
  ownerId: z.string().max(255).nullish().transform((v) => v ?? null),
});
export type DeskLeadInput = z.infer<typeof deskLeadInputSchema>;

/** A demo needs a real date and time and who gives it; the next step is always chosen (unless the lead is closed). */
export function stageProblem(resultStatus: string, d: { demoAt: string | null; demoById: string | null; nextStep: string | null }, now = Date.now()): string | null {
  if (isClosed(resultStatus)) return null;
  if (resultStatus === "Demo Booked") {
    if (!d.demoAt) return "Pick the exact date and time of the demo.";
    if (t(d.demoAt) < now - 10 * 60_000) return "The demo time is in the past. If the demo has happened, choose Demo Done instead.";
    if (!d.demoById) return "Choose who gives the demo (Vital, Kunal Mishra or Sonia).";
  }
  if (!d.nextStep) return "Choose what your next contact is for.";
  return null;
}

/** "Follow-up required unless the lead is Won or Not interested": the check the server and the form both use. */
export function followUpProblem(resultStatus: string, nextFollowUpAt: string | null, now = Date.now()): string | null {
  if (isClosed(resultStatus)) return null;
  if (!nextFollowUpAt) return "Pick the next follow-up date and time.";
  if (t(nextFollowUpAt) < now - 10 * 60_000) return "The follow-up is in the past. Pick a later date and time.";
  return null;
}
