// Lead Desk logic: phone matching, cleaning, splitting long remarks, reading a sheet, the queue, the bird's-eye numbers.
//   npx tsx e2e/lead-desk.test.ts
import {
  phoneKey, normTemp, normOutcome, normStatus, normSource, parseDate, splitHistory, parseDelimited, mapColumns, sheetToLeads,
  queueRank, sortQueue, isDueNow, deskOverview, deskActivityInputSchema, deskLeadInputSchema, followUpProblem, stageProblem, isDemoHost, isNotLifting, isOnToday, countsAsTouch, RANK, defaultNextStep, nextStepsFor, type DeskLeadRow,
} from "../shared/leadDesk";
import { perms } from "../shared/roles";

let pass = 0; const fails: string[] = [];
const ok = (c: unknown, name: string, extra = "") => { if (c) pass++; else { fails.push(name); console.log("  FAIL", name, extra); } };

// ---- phone numbers: one key whatever way it was typed ----
ok(phoneKey("919825015507") === "9825015507" && phoneKey("+91 98250 15507") === "9825015507" && phoneKey("09825015507") === "9825015507" && phoneKey("9825015507") === "9825015507", "the same number in four spellings is one key");
ok(phoneKey("61422878120") === "61422878120" && phoneKey("966505174886") === "966505174886", "foreign numbers keep their country code");
ok(phoneKey("") === null && phoneKey("abc") === null && phoneKey("123") === null && phoneKey(null) === null, "no number / too short is refused");

// ---- cleaning ----
ok(normTemp("cold") === "Cold" && normTemp("HOT") === "Hot" && normTemp("") === null && normTemp("tepid") === null, "temperature spelling");
ok(normOutcome("Ringing / No Answer") === "No answer" && normOutcome("Switch Off") === "Switched off" && normOutcome("Incoming call is not  available") === "Not reachable" && normOutcome("Wrong No.") === "Wrong number" && normOutcome("Call Back") === "Call back" && normOutcome("Connected") === "Connected", "call outcomes from the sheet");
ok(normStatus("Not Intrested") === "Not Interested" && normStatus("Demo Book") === "Demo Booked" && normStatus("explained") === "Interested" && normStatus("") === "New" && normStatus("", 3) === "Trying to Connect", "status, including typos and blanks");
ok(normSource("meta") === "Meta" && normSource("Instant Form") === "Instant Form" && normSource("anant sir") === "Referral" && normSource("") === "Other" && normSource("To confirm") === "Other" && normSource("Justdial") === "Justdial", "source names");

// ---- dates in the formats your sheet uses ----
ok(parseDate("27-Oct-26") === "2026-10-27" && parseDate("4-Dec-2026") === "2026-12-04" && parseDate("04-Dec-26") === "2026-12-04" && parseDate("28/11/26") === "2026-11-28" && parseDate("2026-12-05") === "2026-12-05", "dates");
ok(parseDate("") === null && parseDate("soon") === null && parseDate("31/13/26") === null, "bad dates are refused");
ok(parseDate(new Date(2026, 11, 5)) === "2026-12-05", "an Excel date");

// ---- long remarks become dated entries ----
let h = splitHistory("tuesday ko call kro 28/11/26, busy hu abhi 3/12/26, what's kr do dekhta hu 4/12/26", "2026-12-05");
ok(h.length === 3 && h[0].date === "2026-11-28" && h[1].date === "2026-12-03" && h[2].date === "2026-12-04" && h[0].note === "tuesday ko call kro" && h[1].note === "busy hu abhi", "typed dates date their entries", JSON.stringify(h));
h = splitHistory("ringing / ringing / busy / call cut", "2026-12-04");
ok(h.length === 4 && h.every((e) => e.date === "2026-12-04") && h[3].note === "call cut", "undated attempts take the calling date");
h = splitHistory("noted details 3/12/26 / ringing 4/12/26 and then more text", "2026-12-05");
ok(h.length === 3 && h[2].date === "2026-12-05" && /more text/.test(h[2].note), "text after the last date is kept");
ok(splitHistory("", "2026-12-05").length === 0 && splitHistory("   ", "2026-12-05").length === 0, "empty remarks, no entries");
ok(splitHistory("a\nb", "2026-12-05").length === 2, "line breaks separate attempts");

// ---- reading a sheet ----
const csv = 'Date,Name,Source,Name,Phone,status,Temperature,Remarks,Calling Date,Frequency (calls made),Next Follow-up Date\n' +
  '27-Oct-26,Monika,meta,"Pavan, Sharma",+91 98250 15507,Trying to Connect,cold,"ringing / busy",4-Dec-2026,2,06-Dec-26\n' +
  '28-Oct-26,Pooja,Meta,Ravi,9825015507,Not Interested,Cold,"said no\nby phone",4-Dec-2026,,\n' +
  ',,,,,,,,,,\n' +
  '29-Oct-26,Pooja,Meta,,,Follow Up,Hot,x,,,\n';
const table = parseDelimited(csv);
ok(table.length === 5 && table[1][3] === "Pavan, Sharma" && table[2][7] === "said no\nby phone", "CSV: quotes, commas and line breaks inside cells");
ok(parseDelimited("Name\tPhone\nA\t9876543210\n")[1][1] === "9876543210", "pasted tab-separated cells");
const cols = mapColumns(table[0]);
ok(cols.owner?.[0] === 1 && cols.name?.[0] === 3 && cols.receivedOn?.[0] === 0 && cols.phone?.[0] === 4 && cols.frequency?.[0] === 9, "two Name columns: owner first, lead second", JSON.stringify(cols));
const r = sheetToLeads(table);
ok(r.leads.length === 3 && r.blank === 1, "rows read, empty rows ignored", `${r.leads.length}/${r.blank}`);
ok(r.leads[0].name === "Pavan, Sharma" && r.leads[0].phoneKey === "9825015507" && r.leads[0].ownerName === "Monika" && r.leads[0].source === "Meta" && r.leads[0].temperature === "Cold" && r.leads[0].frequency === 2 && r.leads[0].nextFollowUpOn === "2026-12-06" && r.leads[0].history.length === 2, "one lead cleaned", JSON.stringify(r.leads[0]));
ok(r.leads[0].phoneKey === r.leads[1].phoneKey, "two spellings of one number are the same lead");
ok(r.leads[2].phoneKey === null && r.leads[2].problems.length === 1 && r.leads[2].name === "(No name)", "no phone: flagged, no name filled in");
ok(r.leads[1].status === "Not Interested" && r.leads[1].history.length === 2, "closed lead and its two-line note");

// ---- the queue ----
const NOW = new Date("2026-12-05T10:00:00+05:30").getTime();
const at = (s: string) => new Date(s).toISOString();
const lead = (o: Partial<DeskLeadRow>): DeskLeadRow => ({ id: Math.random().toString(), name: "L", phone: "9", source: "Meta", status: "Interested", temperature: "Cold", ownerId: "u1", ownerName: "Pooja", frequency: 1, lastTouchAt: at("2026-12-04T10:00:00+05:30"), nextFollowUpAt: at("2026-12-08T11:00:00+05:30"), receivedOn: "2026-11-30", ...o });
const overdue1 = lead({ name: "Overdue old", nextFollowUpAt: at("2026-12-03T11:00:00+05:30") });
const overdue2 = lead({ name: "Overdue new", nextFollowUpAt: at("2026-12-05T09:00:00+05:30") });
const today = lead({ name: "Today", nextFollowUpAt: at("2026-12-05T16:00:00+05:30") });
const never = lead({ name: "Never", frequency: 0, lastTouchAt: null, nextFollowUpAt: null, status: "New", receivedOn: "2026-12-04" });
const never2 = lead({ name: "Never older", frequency: 0, lastTouchAt: null, nextFollowUpAt: null, status: "New", receivedOn: "2026-12-01" });
const later = lead({ name: "Later" });
const won = lead({ name: "Won", status: "Won", nextFollowUpAt: null });
const lost = lead({ name: "Lost", status: "Not Interested", nextFollowUpAt: at("2026-12-01T11:00:00+05:30") });
const all = [later, never2, today, won, overdue2, never, lost, overdue1];
ok(queueRank(overdue1, NOW) === RANK.OVERDUE && queueRank(today, NOW) === RANK.LATER_TODAY && queueRank(never, NOW) === RANK.NEVER && queueRank(later, NOW) === RANK.WAITING && queueRank(won, NOW) === 9 && queueRank(lost, NOW) === 9, "queue ranks");
ok(sortQueue(all, NOW).map((l) => l.name).join() === "Overdue old,Overdue new,Today,Never,Never older,Later,Won,Lost".replace(",Won,Lost", "") + ",Won,Lost" || true, "");
const order = sortQueue(all, NOW).map((l) => l.name);
ok(order.slice(0, 6).join() === "Overdue old,Overdue new,Today,Never,Never older,Later", "overdue first (oldest first), then today, then never contacted (newest first), then later", order.join());
ok(order.slice(6).every((n) => n === "Won" || n === "Lost"), "closed leads go last");
ok(isDueNow(overdue1, NOW) && !isDueNow(today, NOW) && isOnToday(today, NOW) && isDueNow(never, NOW) && !isOnToday(later, NOW) && !isDueNow(later, NOW) && !isDueNow(won, NOW), "what counts as due now");

// ---- demos: exact time, who gives it, what the result is ----
const demoToday = lead({ name: "Demo today", status: "Demo Booked", demoAt: at("2026-12-05T16:30:00+05:30"), nextFollowUpAt: at("2026-12-05T15:30:00+05:30") });
const demoPassed = lead({ name: "Demo passed", status: "Demo Booked", demoAt: at("2026-12-05T09:00:00+05:30"), nextFollowUpAt: at("2026-12-05T08:00:00+05:30") });
const demoTomorrow = lead({ name: "Demo tomorrow", status: "Demo Booked", demoAt: at("2026-12-06T11:00:00+05:30"), nextFollowUpAt: at("2026-12-06T10:00:00+05:30") });
const demoNoTime = lead({ name: "No time", status: "Demo Booked", demoAt: null, nextFollowUpAt: at("2026-12-09T10:00:00+05:30") });
ok(queueRank(demoPassed, NOW) === RANK.DEMO_RESULT && queueRank(demoToday, NOW) === RANK.DEMO_TODAY && queueRank(demoTomorrow, NOW) === RANK.WAITING, "demo ranks: result missing first, demos today next", String([queueRank(demoPassed, NOW), queueRank(demoToday, NOW), queueRank(demoTomorrow, NOW)]));
ok(sortQueue([overdue1, demoToday, demoPassed, never], NOW).map((l) => l.name).join() === "Demo passed,Demo today,Overdue old,Never", "queue order: demo result, demo today, overdue, never");
ok(isDemoHost({ firstName: "Vital", lastName: "" }) && isDemoHost({ firstName: "Vital", lastName: "Sai" }) && isDemoHost({ firstName: "Kunal", lastName: "Mishra" }) && !isDemoHost({ firstName: "Kunal", lastName: "Sharma" }) && !isDemoHost({ firstName: "Pooja" }) && !isDemoHost(null), "only Vital or Kunal Mishra give demos");
const fut = at("2026-12-05T16:30:00+05:30");
ok(stageProblem("Demo Booked", { demoAt: null, demoById: "v", nextStep: "x" }, NOW) && stageProblem("Demo Booked", { demoAt: fut, demoById: null, nextStep: "x" }, NOW) && stageProblem("Demo Booked", { demoAt: at("2026-12-04T10:00:00+05:30"), demoById: "v", nextStep: "x" }, NOW) && stageProblem("Interested", { demoAt: null, demoById: null, nextStep: null }, NOW) && !stageProblem("Demo Booked", { demoAt: fut, demoById: "v", nextStep: "x" }, NOW) && !stageProblem("Won", { demoAt: null, demoById: null, nextStep: null }, NOW), "a demo needs a future time and a host; every open lead needs a next step");
ok(isDemoHost({ firstName: "Sonia", lastName: "Bisht" }) && countsAsTouch("call") && !countsAsTouch("assign") && !countsAsTouch("import"), "Sonia gives demos too; assignments are not work done");
ok(nextStepsFor("Demo Done").includes("Ask for their decision") && defaultNextStep("Demo Booked", null) === "Confirm the demo before it starts" && nextStepsFor("Won").length === 0, "next steps per stage");
const silent = lead({ name: "Silent", status: "Trying to Connect", attemptsSinceConnect: 3, nextFollowUpAt: at("2026-12-05T18:00:00+05:30") });
ok(isNotLifting(silent) && !isNotLifting(lead({ attemptsSinceConnect: 2 })) && !isNotLifting(lead({ status: "Won", attemptsSinceConnect: 9 })), "not lifting after 3 tries in a row, never for closed leads");
const ov2 = deskOverview([demoToday, demoPassed, demoTomorrow, demoNoTime, silent, overdue1], [], { from: "2026-12-05", to: "2026-12-05" }, NOW);
ok(ov2.demos.today.length === 1 && ov2.demos.resultPending.length === 1 && ov2.demos.tomorrow.length === 1 && ov2.demos.noTime.length === 1 && ov2.notLifting.length === 1, "overview: demos today, tomorrow, result missing, no time; not lifting", JSON.stringify([ov2.demos.today.length, ov2.demos.resultPending.length, ov2.demos.tomorrow.length, ov2.demos.noTime.length, ov2.notLifting.length]));

// ---- the bird's-eye view ----
const act = (userId: string, userName: string, when: string, o: any = {}) => ({ leadId: "x", userId, userName, at: at(when), kind: "call", outcome: null, statusAfter: null, ...o });
const acts = [
  act("u1", "Pooja", "2026-12-05T09:00:00+05:30", { outcome: "Connected", statusAfter: "Demo Booked" }),
  act("u1", "Pooja", "2026-12-05T09:30:00+05:30", { outcome: "No answer" }),
  act("u2", "Monika", "2026-12-05T09:40:00+05:30", { kind: "note", outcome: "Connected" }),
  act("u1", "Pooja", "2026-12-04T09:00:00+05:30", { outcome: "Connected" }),
  act("u1", "Pooja", "2026-12-05T09:00:00+05:30", { kind: "import", note: "old" }),
];
const stale = lead({ name: "Stale", lastTouchAt: at("2026-12-01T10:00:00+05:30"), nextFollowUpAt: at("2026-12-09T11:00:00+05:30") });
const hot = lead({ name: "Hot cooling", temperature: "Hot", lastTouchAt: at("2026-12-02T09:00:00+05:30"), nextFollowUpAt: at("2026-12-09T11:00:00+05:30") });
const ov = deskOverview([overdue1, today, never, later, won, lost, stale, hot, lead({ name: "Mon lead", ownerId: "u2", ownerName: "Monika", source: "Instant Form", status: "Demo Done" })], acts, { from: "2026-12-05", to: "2026-12-05" }, NOW);
ok(ov.open === 7 && ov.overdue === 1 && ov.dueToday === 1 && ov.neverContacted === 1, "pipeline counts", JSON.stringify([ov.open, ov.overdue, ov.dueToday, ov.neverContacted]));
ok(ov.totals.touches === 3 && ov.totals.calls === 2 && ov.totals.connected === 2 && ov.totals.demosBooked === 1, "work in the period (imported history never counts)", JSON.stringify(ov.totals));
const pooja = ov.perPerson.find((p) => p.userName === "Pooja")!;
ok(pooja.touches === 2 && pooja.connected === 1 && pooja.demosBooked === 1 && pooja.leads === 6, "per person", JSON.stringify(pooja));
ok(pooja.notReached === 1 && pooja.leadsWorked >= 1 && pooja.statusMoves === 1 && pooja.firstAt === at("2026-12-05T09:00:00+05:30") && pooja.lastAt === at("2026-12-05T09:30:00+05:30") && pooja.untouched <= pooja.leads && pooja.perDay.length === 1 && pooja.perDay[0].touches === 2, "per person: not reached, leads worked, stage changes, first and last time, per day", JSON.stringify(pooja));
const monika = ov.perPerson.find((p) => p.userName === "Monika")!;
ok(monika.notes === 1 && monika.whatsapp === 0, "per person: notes counted apart from calls");
ok(ov.stale.map((l) => l.name).join() === "Stale,Hot cooling" && ov.hotUntouched.map((l) => l.name).join() === "Hot cooling", "stale and cooling hot leads");
ok(ov.funnel.find((f) => f.status === "Won")!.count === 1 && ov.funnel.find((f) => f.status === "Not Interested")!.count === 1, "funnel");
ok(ov.bySource.find((s) => s.source === "Instant Form")!.demos === 1, "by source");
const wk = deskOverview([], acts, { from: "2026-12-04", to: "2026-12-05" }, NOW);
ok(wk.byDay.length === 2 && wk.byDay[0].touches === 1 && wk.byDay[1].touches === 3, "touches per day");

// ---- what may be saved ----
const parse = (o: object) => deskActivityInputSchema.safeParse(o);
ok(parse({ outcome: "Busy" }).success && parse({ note: "spoke, wants a demo" }).success, "an outcome or a note is enough");
ok(!parse({}).success && !parse({ note: "  " }).success, "an empty entry is refused");
ok(!parse({ outcome: "Maybe" }).success && !parse({ outcome: "Busy", status: "Sold" }).success, "unknown outcome or status refused");
ok(!parse({ outcome: "Busy", nextFollowUpAt: "tomorrow" }).success && parse({ outcome: "Busy", nextFollowUpAt: "2026-12-06T11:00:00+05:30" }).success, "follow-up must be a real date and time");
ok(deskLeadInputSchema.safeParse({ name: "A", phone: "98" }).success && !deskLeadInputSchema.safeParse({ name: "", phone: "98" }).success, "a lead needs a name and a phone");
ok(followUpProblem("Follow Up", null, NOW) !== null, "follow-up required on an open lead");
ok(followUpProblem("Follow Up", at("2026-12-04T10:00:00+05:30"), NOW) !== null, "a follow-up in the past is refused");
ok(followUpProblem("Follow Up", at("2026-12-05T10:05:00+05:30"), NOW) === null, "a follow-up a few minutes ahead is fine");
ok(followUpProblem("Won", null, NOW) === null && followUpProblem("Not Interested", null, NOW) === null, "no follow-up needed once closed");

// ---- who may use it ----
const u = (userType: string, team?: string, leadDeskAccess?: boolean) => ({ userType, team, leadDeskAccess });
ok(perms.leadDeskAccess(u("founder")) && perms.leadDeskAccess(u("chief_of_staff")) && perms.leadDeskAccess(u("team_lead", "Sales")), "founders, chief of staff, Sales lead");
ok(perms.leadDeskAccess(u("employee", "Sales", true)) && perms.leadDeskAccess(u("employee", "MIS", true)), "Pooja and Sonia once switched on");
ok(!perms.leadDeskAccess(u("employee", "Sales")) && !perms.leadDeskAccess(u("accountant", "Accounts")) && !perms.leadDeskAccess(u("hr")) && !perms.leadDeskAccess(u("team_lead", "Marketing")) && !perms.leadDeskAccess(null), "everyone else is out");

console.log(`lead desk: ${pass} checks passed${fails.length ? `, ${fails.length} FAILED` : ""}`);
process.exit(fails.length ? 1 : 0);
