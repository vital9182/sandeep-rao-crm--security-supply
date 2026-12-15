// Present / absent rules.  npx tsx e2e/attendance.test.ts
import { attendanceStatus, dayCounts, type AttRow } from "../shared/attendance";
let pass = 0; const fails: string[] = [];
const ok = (c: unknown, name: string) => { if (c) pass++; else { fails.push(name); console.log("  FAIL", name); } };
const T = "2026-12-10";
ok(attendanceStatus({ date: "2026-12-09", today: T, updated: 1, mark: null }) === "present", "updated a story = present");
ok(attendanceStatus({ date: "2026-12-09", today: T, updated: 0, mark: null }) === "absent", "nothing updated and the day is over = absent");
ok(attendanceStatus({ date: T, today: T, updated: 0, mark: null }) === "pending", "nothing yet today = pending, not absent");
ok(attendanceStatus({ date: T, today: T, updated: 2, mark: null }) === "present", "updated today = present");
ok(attendanceStatus({ date: "2026-12-09", today: T, updated: 3, mark: "absent" }) === "absent", "a hand mark of absent wins over updates");
ok(attendanceStatus({ date: "2026-12-09", today: T, updated: 0, mark: "present" }) === "present", "a hand mark of present wins over nothing");
ok(attendanceStatus({ date: T, today: T, updated: 0, mark: "absent" }) === "absent", "can mark absent today");
ok(attendanceStatus({ date: "2026-12-09", today: T, updated: 0, mark: null }) === "absent", "taking the mark off goes back to the worked-out result");
const row = (userId: string, date: string, status: AttRow["status"]): AttRow => ({ userId, userName: userId, team: null, date, stories: 1, updated: 0, mark: null, status });
const c = dayCounts([row("a", "d1", "present"), row("b", "d1", "absent"), row("c", "d1", "absent"), row("a", "d2", "pending")]);
ok(c.get("d1")!.present === 1 && c.get("d1")!.absent === 2 && c.get("d2")!.pending === 1, "calendar counts per day");
console.log(`attendance: ${pass} checks passed${fails.length ? `, ${fails.length} FAILED` : ""}`);
process.exit(fails.length ? 1 : 0);
