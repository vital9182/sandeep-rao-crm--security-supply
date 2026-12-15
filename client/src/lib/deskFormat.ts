import { istDate } from "@shared/istDate";
import { serverNow } from "@/lib/serverTime";
import { queueRank, RANK } from "@shared/leadDesk";

const IST = "Asia/Kolkata";
const parts = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { timeZone: IST, ...o }).format(d);

/** "Fri 4 Dec, 5:12 PM" (India time, whatever the phone's clock says). */
export const fmtWhen = (iso: string | number | Date | null | undefined) => (iso ? parts(new Date(iso), { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).replace(" at ", ", ") : "—");
export const fmtDay = (iso: string | Date | null | undefined) => (iso ? parts(new Date(iso), { weekday: "short", day: "numeric", month: "short" }) : "—");
export const fmtTime = (iso: string | Date | null | undefined) => (iso ? parts(new Date(iso), { hour: "numeric", minute: "2-digit", hour12: true }) : "—");

/** "2 hours ago", "in 3 days" */
export function relative(iso: string | Date | null | undefined, now = serverNow()): string {
  if (!iso) return "never";
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff), mins = Math.round(abs / 60000);
  const text = mins < 1 ? "just now" : mins < 60 ? `${mins} min` : mins < 60 * 24 ? `${Math.round(mins / 60)} hr` : `${Math.round(mins / 1440)} day${Math.round(mins / 1440) === 1 ? "" : "s"}`;
  return mins < 1 ? text : diff < 0 ? `${text} ago` : `in ${text}`;
}

/** The value a <input type="datetime-local"> needs, for an India time. */
export function toInput(d: Date | string | null | undefined): string {
  if (!d) return "";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: IST, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(d)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
/** What the input holds (India time) back to an exact moment. */
export const fromInput = (v: string): Date | null => (v ? new Date(`${v}:00+05:30`) : null);

/** Ready-made follow-up times (India time). */
export const followUpPresets = (now = serverNow()) => {
  const at = (days: number, hh: string) => new Date(`${istDate(now + days * 86_400_000)}T${hh}:00+05:30`);
  const nextMonday = (() => { const dow = new Date(`${istDate(now)}T00:00:00Z`).getUTCDay(); return at(((8 - dow) % 7) || 7, "11:00"); })();
  return [
    { id: "2h", label: "In 2 hours", at: new Date(now + 2 * 3_600_000) },
    { id: "tom", label: "Tomorrow 11 AM", at: at(1, "11:00") },
    { id: "3d", label: "In 3 days", at: at(3, "11:00") },
    { id: "mon", label: "Next Monday", at: nextMonday },
  ];
};
/** A sensible follow-up to suggest after a given outcome. */
export function suggestFollowUp(outcome: string | null, now = serverNow()): Date {
  const p = followUpPresets(now);
  if (outcome === "Connected") return p[1].at;
  if (outcome === "Call back") return p[0].at;
  if (outcome === "Switched off" || outcome === "Not reachable") return p[1].at;
  return new Date(now + 3 * 3_600_000); // no answer / busy / call cut: try again later today
}

export type FollowUpState = { label: string; tone: "red" | "amber" | "green" | "grey" };
/** The one-line "when" for a lead: a demo that needs its result, a demo today, an overdue call, a call later today, or a later date. */
export function followUpState(l: { nextFollowUpAt: string | null; frequency: number; status: string; demoAt?: string | null }, now = serverNow()): FollowUpState {
  const r = queueRank(l as any, now);
  if (r === 9) return { label: "Closed", tone: "grey" };
  if (r === RANK.DEMO_RESULT) return { label: `Demo was ${fmtTime(l.demoAt)}: log the result`, tone: "red" };
  if (r === RANK.DEMO_TODAY) return { label: `Demo today ${fmtTime(l.demoAt)}`, tone: "amber" };
  if (r === RANK.OVERDUE) return { label: `Overdue · ${relative(l.nextFollowUpAt, now).replace(" ago", "")}`, tone: "red" };
  if (r === RANK.LATER_TODAY) return { label: `Today ${fmtTime(l.nextFollowUpAt)}`, tone: "amber" };
  if (r === RANK.NEVER) return { label: "Never contacted", tone: "amber" };
  if (l.status === "Demo Booked" && !l.demoAt) return { label: "Demo time missing", tone: "red" };
  if (l.status === "Demo Booked") return { label: `Demo ${fmtDay(l.demoAt)}, ${fmtTime(l.demoAt)}`, tone: "green" };
  return l.nextFollowUpAt ? { label: fmtDay(l.nextFollowUpAt), tone: "green" } : { label: "No follow-up set", tone: "grey" };
}
/** "Confirm the demo before it starts · Today 4:30 PM", the purpose and the time of the next contact. */
export function nextLine(l: { nextStep?: string | null; nextFollowUpAt: string | null; status: string }): string {
  if (l.status === "Won" || l.status === "Not Interested") return "";
  const when = l.nextFollowUpAt ? fmtWhen(l.nextFollowUpAt) : "";
  return [l.nextStep || "", when].filter(Boolean).join(" · ");
}
export const TONE: Record<FollowUpState["tone"], string> = {
  red: "bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-300 border-red-200 dark:border-red-500/40",
  amber: "bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/40",
  green: "bg-green-100 dark:bg-green-500/20 text-green-700 dark:text-green-300 border-green-200 dark:border-green-500/40",
  grey: "bg-muted text-foreground/70 border-border",
};
export const STATUS_TONE: Record<string, string> = {
  New: "bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300", "Trying to Connect": "bg-slate-200 dark:bg-slate-500/25 text-slate-700 dark:text-slate-200",
  Interested: "bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300", "Demo Booked": "bg-orange-100 dark:bg-orange-500/20 text-orange-700 dark:text-orange-300",
  "Demo Done": "bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300", Won: "bg-green-100 dark:bg-green-500/20 text-green-700 dark:text-green-300",
  "Not Interested": "bg-muted text-foreground/70",
};
export const TEMP_TONE: Record<string, string> = { Hot: "bg-red-500", Warm: "bg-amber-400", Cold: "bg-sky-400" };
export const waLink = (phone: string) => { const d = phone.replace(/\D/g, ""); return `https://wa.me/${d.length === 10 ? "91" + d : d}`; };
export const telLink = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
