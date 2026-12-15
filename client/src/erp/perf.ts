// How productive people are, worked out from their tasks. Everything here is plain arithmetic on the task list, so a manager can see where a score comes from.
import type { Person } from "@shared/erp/org";
import { Task } from "./work";

export const PARTS = [
  { key: "output", label: "Verified output vs target", help: "Work finished and checked by the person who gave it, out of everything due" },
  { key: "discipline", label: "Task completion and due-date discipline", help: "Finished on time, against finished plus still overdue" },
  { key: "quality", label: "Quality, accuracy and rework", help: "The rating given when work is verified, less the cost of sending work back" },
  { key: "ownership", label: "Ownership, updates and follow-up", help: "Accepted the work and kept the giver informed" },
  { key: "quadrant", label: "Quadrant and time-use discipline", help: "How much of the finished work was important (not just urgent or trivial)" },
] as const;
export type PartKey = (typeof PARTS)[number]["key"];
export type Weights = Record<PartKey, number>;
/** Fewest tasks in a period before a person is scored and ranked. */
export const MIN_TASKS = 3;
export const DEFAULT_WEIGHTS: Weights = { output: 40, discipline: 25, quality: 20, ownership: 10, quadrant: 5 };

export const QUADRANTS = [
  { n: 1, label: "Urgent and important", note: "Do now", colour: "#c0392b" },
  { n: 2, label: "Important, not urgent", note: "Plan it", colour: "#1f8f6a" },
  { n: 3, label: "Urgent, not important", note: "Delegate", colour: "#d08a1f" },
  { n: 4, label: "Neither", note: "Drop or batch", colour: "#8b95a7" },
] as const;

const dueDay = (t: Task) => String(t.due).slice(0, 10);
export const inPeriod = (t: Task, from: string, to: string) => dueDay(t) >= from && dueDay(t) <= to;
const done = (t: Task) => t.status === "Done";
const overdue = (t: Task, now = Date.now()) => !done(t) && new Date(t.due).getTime() < now;
export const ageDays = (t: Task, now = Date.now()) => Math.max(0, Math.floor((now - new Date(t.assignedAt ?? t.due).getTime()) / 86_400_000));
export const daysLate = (t: Task, now = Date.now()) => Math.max(0, Math.floor((now - new Date(t.due).getTime()) / 86_400_000));
const wasLate = (t: Task) => done(t) && !!t.doneAt && new Date(t.doneAt).getTime() > new Date(t.due).getTime();

export type Stats = {
  assigned: number; closed: number; pending: number; overdue: number; verified: number; late: number; rework: number; unverified: number;
  scheduled: number; adhoc: number; hours: number; quality: number | null;
  parts: Record<PartKey, number>; score: number | null;
};

const clamp = (n: number) => Math.max(0, Math.min(100, n));

export function statsOf(tasks: Task[], weights: Weights = DEFAULT_WEIGHTS, now = Date.now()): Stats {
  const closed = tasks.filter(done), over = tasks.filter((t) => overdue(t, now));
  const verified = closed.filter((t) => t.verified);
  const onTime = closed.filter((t) => !wasLate(t));
  const rated = verified.filter((t) => t.quality);
  const quality = rated.length ? rated.reduce((a, t) => a + (t.quality ?? 0), 0) / rated.length : null;
  const reworkTotal = closed.reduce((a, t) => a + (t.rework ?? 0), 0);
  const updated = tasks.filter((t) => t.acceptedAt && (t.comments.length > 0 || done(t)));
  const important = closed.filter((t) => (t.quadrant ?? 2) <= 2);
  const have = tasks.length > 0;
  // A finished task that nobody has checked yet counts for 60%: the giver's check is what proves it
  const output = have ? clamp(((verified.length + 0.6 * (closed.length - verified.length)) / tasks.length) * 100) : 0;
  const discipline = closed.length + over.length ? clamp((onTime.length / (closed.length + over.length)) * 100) : 0;
  const q = clamp((quality ?? 3.5) * 20 - (closed.length ? (reworkTotal / closed.length) * 25 : 0));
  const parts: Record<PartKey, number> = {
    output, discipline, quality: q,
    ownership: have ? clamp((updated.length / tasks.length) * 100) : 0,
    quadrant: closed.length ? clamp((important.length / closed.length) * 100) : 0,
  };
  const total = PARTS.reduce((a, p) => a + weights[p.key], 0) || 1;
  return {
    assigned: tasks.length, closed: closed.length, pending: tasks.length - closed.length, overdue: over.length, verified: verified.length,
    late: closed.filter(wasLate).length, rework: reworkTotal, unverified: closed.length - verified.length,
    scheduled: tasks.filter((t) => t.kind === "Scheduled").length, adhoc: tasks.filter((t) => t.kind !== "Scheduled").length,
    hours: tasks.reduce((a, t) => a + (t.hours ?? 0), 0), quality, parts,
    score: have ? Math.round(PARTS.reduce((a, p) => a + parts[p.key] * weights[p.key], 0) / total) : null,
  };
}

export type PersonScore = { person: Person; stats: Stats; before: number | null; trend: "up" | "down" | "flat" };

/** Every person who had work in the period, with their score and whether it moved against the period before. */
export function scoreboard(tasks: Task[], people: Person[], range: { from: string; to: string; previous: { from: string; to: string } }, weights: Weights): PersonScore[] {
  const byPerson = new Map<string, Task[]>();
  for (const t of tasks) byPerson.set(t.assigneeId, [...(byPerson.get(t.assigneeId) ?? []), t]);
  const out: PersonScore[] = [];
  for (const p of people) {
    const mine = byPerson.get(p.id);
    if (!mine) continue;
    const now = mine.filter((t) => inPeriod(t, range.from, range.to));
    if (now.length < MIN_TASKS) continue; // two or three tasks say nothing about a person
    const stats = statsOf(now, weights);
    const before = statsOf(mine.filter((t) => inPeriod(t, range.previous.from, range.previous.to)), weights);
    const b = before.assigned ? before.score : null;
    out.push({ person: p, stats, before: b, trend: b === null || stats.score === null ? "flat" : stats.score - b >= 3 ? "up" : stats.score - b <= -3 ? "down" : "flat" });
  }
  return out;
}

/** What the manager should do next about one person, in plain words. */
export function nextActions(s: Stats): string[] {
  const out: string[] = [];
  if (s.overdue) out.push(`Review ${s.overdue} overdue task${s.overdue === 1 ? "" : "s"}`);
  if (s.unverified) out.push(`Verify ${s.unverified} finished task${s.unverified === 1 ? "" : "s"} and rate the quality`);
  if (s.rework >= 2) out.push("Coach on quality: work has been sent back more than once");
  if (s.parts.quadrant < 50 && s.closed) out.push("Help plan time: too much of the work is urgent or minor");
  if (s.parts.ownership < 60) out.push("Ask for regular updates: tasks go quiet");
  if (s.parts.discipline < 60 && !s.overdue) out.push("Agree realistic due dates: finished work is arriving late");
  if (!out.length) out.push("Keep going: recognise the good work");
  return out;
}

export const tone = (n: number | null) => (n === null ? "#8b95a7" : n >= 85 ? "#1f8f6a" : n >= 70 ? "#2c6fbb" : n >= 55 ? "#d08a1f" : "#c0392b");
