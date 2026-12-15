// Present / absent for a person on a day, worked out from their daily (repeating) stories, unless someone marked it by hand.
export type AttStatus = "present" | "absent" | "pending";
export type AttMark = "present" | "absent" | null;

/**
 * - A hand mark always wins (it can be taken off again).
 * - Otherwise: updated at least one daily story -> present (even if it was done late);
 *   nothing updated and the day is over -> absent; nothing updated yet today -> pending.
 */
export function attendanceStatus(a: { date: string; today: string; updated: number; mark: AttMark }): AttStatus {
  if (a.mark) return a.mark;
  if (a.updated > 0) return "present";
  return a.date < a.today ? "absent" : "pending";
}

export type AttRow = { userId: string; userName: string; team: string | null; date: string; stories: number; updated: number; mark: AttMark; markedByName?: string | null; status: AttStatus };

/** Counts per day for the calendar. */
export function dayCounts(rows: AttRow[]): Map<string, { present: number; absent: number; pending: number }> {
  const out = new Map<string, { present: number; absent: number; pending: number }>();
  for (const r of rows) {
    const c = out.get(r.date) ?? { present: 0, absent: 0, pending: 0 };
    c[r.status]++;
    out.set(r.date, c);
  }
  return out;
}
