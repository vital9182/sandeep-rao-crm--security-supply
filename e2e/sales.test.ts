// Sales numbers: how reports add up, the date ranges, the input rules and who may see the dashboard.  npx tsx e2e/sales.test.ts
import { deskDayNumbers, byDay, byPerson, byProduct, changePct, daysIn, guessProduct, mergeTeam, previousRange, salesRange, salesReportInputSchema, sumRows, type SalesRow } from "../shared/sales";
import { perms } from "../shared/roles";

let pass = 0; const fails: string[] = [];
const ok = (c: unknown, name: string, extra = "") => { if (c) pass++; else { fails.push(name); console.log("  FAIL", name, extra); } };
const row = (o: Partial<SalesRow>): SalesRow => ({ id: Math.random().toString(), storyId: null, userId: "u1", userName: "Akruti", reportDate: "2026-12-01", product: "razorveda", calls: 0, connected: 0, followUps: 0, orders: 0, orderValue: "0", demosBooked: null, demosDone: null, targetValue: null, reason: null, ...o });

// adding up (numbers arrive from the database as strings)
const rows = [
  row({ userId: "u1", userName: "Akruti", reportDate: "2026-12-01", calls: 147, connected: 8, followUps: 3, orders: 5, orderValue: "10348.00" }),
  row({ userId: "u1", userName: "Akruti", reportDate: "2026-12-02", calls: 103, connected: 6, followUps: 2, orders: 4, orderValue: "15200.00" }),
  row({ userId: "u2", userName: "Monika", reportDate: "2026-12-01", calls: 700, connected: 40, followUps: 45, orders: 13, orderValue: "45000.00" }),
  row({ userId: "u3", userName: "Pooja", reportDate: "2026-12-02", product: "agentix", calls: 109, connected: 54, demosBooked: 4, demosDone: 0, orderValue: null, orders: null }),
];
const t = sumRows(rows);
ok(t.orderValue === 70548 && t.orders === 22 && t.calls === 1059 && t.reports === 4 && t.demosBooked === 4, "totals", JSON.stringify(t));
const people = byPerson(rows);
ok(people.map((p) => p.userName).join() === "Monika,Akruti,Pooja", "best revenue first", people.map((p) => p.userName).join());
ok(people[1].days === 2 && people[1].lastDate === "2026-12-02" && people[1].orderValue === 25548, "a person's days, last report and revenue");
ok(byProduct(rows).find((p) => p.product === "razorveda")!.totals.orderValue === 70548 && byProduct(rows).find((p) => p.product === "agentix")!.totals.calls === 109, "split by product");
const days = byDay(rows, "2026-11-30", "2026-12-03");
ok(days.length === 4 && days[0].totals.orderValue === 0 && days[1].totals.orderValue === 55348 && days[3].totals.reports === 0, "every day shown, empty days are zero");
ok(byPerson([row({ userId: null, userName: "Gone Person", orderValue: "100" })])[0].userName === "Gone Person", "a removed person's numbers still count");

// the lead's report IS the team's score: never lead + members
const members = [
  row({ userId: "m1", userName: "Megha", reportDate: "2026-12-01", orderValue: "6600", orders: 1, converted: 2, calls: 200 }),
  row({ userId: "m2", userName: "Akruti", reportDate: "2026-12-01", orderValue: "15200", orders: 2, converted: 4, calls: 103 }),
  row({ userId: "m3", userName: "Divya", reportDate: "2026-12-01", orderValue: "10900", orders: 3, converted: 5, calls: 100 }),
  row({ userId: "m4", userName: "Riya", reportDate: "2026-12-01", orderValue: "12500", orders: 2, calls: 120 }),
];
const lead = row({ userId: "L", userName: "Monika", reportDate: "2026-12-01", orderValue: "45200", converted: 13, calls: 700, orders: null });
let mt = mergeTeam([...members, lead], ["L"]);
ok(mt.team.length === 1 && sumRows(mt.team).orderValue === 45200, "team revenue is the lead's number, not lead + members", String(sumRows(mt.team).orderValue));
ok(sumRows(mt.team).orders === 8, "a number the lead left out comes from the members (orders 1+2+3+2)", String(sumRows(mt.team).orders));
ok(sumRows(mt.team).calls === 700 && sumRows(mt.team).converted === 13, "a number the lead gave wins (calls, converted)");
ok(mt.mismatches.length === 0, "matching totals raise nothing");
mt = mergeTeam([...members, { ...lead, orderValue: "45000" }], ["L"]);
ok(mt.mismatches.length === 1 && mt.mismatches[0].diff === -200 && mt.mismatches[0].memberValue === 45200 && mt.mismatches[0].leadValue === 45000, "a 200 gap is reported", JSON.stringify(mt.mismatches));
ok(sumRows(mt.team).orderValue === 45000, "and the lead's number still stands as the team's");
mt = mergeTeam(members, ["L"]);
ok(sumRows(mt.team).orderValue === 45200 && mt.mismatches.length === 0, "no lead report yet: the members add up, no alarm");
mt = mergeTeam([lead], ["L"]);
ok(sumRows(mt.team).orderValue === 45200 && mt.mismatches.length === 0, "lead only: nothing to compare with");
mt = mergeTeam([...members, lead, row({ userId: "P", userName: "Pooja", product: "agentix", reportDate: "2026-12-01", orderValue: "10000" }), row({ userId: "L", userName: "Monika", product: "agentix", reportDate: "2026-12-01", orderValue: "10000" })], ["L"]);
ok(mt.team.length === 2 && sumRows(mt.team).orderValue === 55200 && mt.mismatches.length === 0, "each product is compared on its own (Razorveda and Agentix)");
mt = mergeTeam([...members, lead, row({ userId: "m1", userName: "Megha", reportDate: "2026-12-02", orderValue: "100" })], ["L"]);
ok(mt.team.length === 2 && sumRows(mt.team.filter((t) => t.reportDate === "2026-12-02")).orderValue === 100, "each day is separate");

// ranges (India dates; 2026-12-03 is a Thursday)
const now = new Date("2026-12-03T10:00:00+05:30");
ok(JSON.stringify(salesRange("today", undefined, now)) === '{"from":"2026-12-03","to":"2026-12-03"}', "today");
ok(salesRange("yesterday", undefined, now).from === "2026-12-02", "yesterday");
ok(JSON.stringify(salesRange("week", undefined, now)) === '{"from":"2026-11-30","to":"2026-12-03"}', "week starts Monday");
ok(JSON.stringify(salesRange("month", undefined, now)) === '{"from":"2026-12-01","to":"2026-12-03"}', "month so far");
ok(JSON.stringify(salesRange("lastMonth", undefined, now)) === '{"from":"2026-11-01","to":"2026-11-30"}', "last month");
ok(JSON.stringify(salesRange("lastMonth", undefined, new Date("2027-01-10T12:00:00+05:30"))) === '{"from":"2026-12-01","to":"2026-12-31"}', "last month across a year");
ok(JSON.stringify(salesRange("custom", { from: "2026-12-05", to: "2026-12-01" }, now)) === '{"from":"2026-12-01","to":"2026-12-05"}', "custom range given backwards is turned round");
ok(salesRange("today", undefined, new Date("2026-12-03T00:10:00+05:30")).from === "2026-12-03" && salesRange("today", undefined, new Date("2026-12-03T23:50:00+05:30")).from === "2026-12-03", "today follows India time");
ok(daysIn({ from: "2026-12-01", to: "2026-12-07" }) === 7, "days in a range");
ok(JSON.stringify(previousRange({ from: "2026-12-01", to: "2026-12-07" })) === '{"from":"2026-11-24","to":"2026-11-30"}', "the stretch before");
ok(changePct(150, 100) === 50 && changePct(50, 100) === -50 && changePct(10, 0) === null, "percent change");

// what the form may send
const base = { product: "razorveda", reportDate: "2026-12-03" };
const parse = (o: object) => salesReportInputSchema.safeParse({ ...base, ...o });
ok(parse({ calls: "147", orderValue: "10,348" }).success, "commas and text numbers are fine");
ok(parse({ orderValue: "₹ 11800" }).success && (parse({ orderValue: "₹ 11800" }) as any).data.orderValue === 11800, "rupee sign is fine");
ok(!parse({}).success && !parse({ calls: "", orders: "" }).success, "an empty report is refused");
ok(!parse({ calls: "-5" }).success && !parse({ calls: "abc" }).success && !parse({ calls: "1.5" }).success, "negative, text and fractions refused");
ok(parse({ orders: "0" }).success, "zero is a real answer");
ok(!parse({ calls: 1, product: "other" }).success && !parse({ calls: 1, reportDate: "3 Dec" }).success, "unknown product and bad date refused");
ok(guessProduct("Agentix calling") === "agentix" && guessProduct("Razorveda calling report") === "razorveda" && guessProduct("calling report") === "razorveda", "product guessed from the title");

// who sees the dashboard
const u = (userType: string, team?: string) => ({ userType, team });
ok(perms.viewSales(u("founder")) && perms.viewSales(u("chief_of_staff")) && perms.viewSales(u("accountant")), "founder, chief of staff, accountant");
ok(perms.viewSales(u("team_lead", "Sales")) && !perms.viewSales(u("team_lead", "Marketing")) && !perms.viewSales(u("team_lead")), "only the Sales team lead");
ok(!perms.viewSales(u("employee", "Sales")) && !perms.viewSales(u("hr")) && !perms.viewSales(null), "not the sellers themselves, HR or signed-out");

// counting a day from Lead Desk work
{
  const a = (leadId: string, kind: string, outcome: string | null, statusAfter: string | null, repeat = false) => ({ leadId, kind, outcome, statusAfter, repeat });
  const n = deskDayNumbers([a("1","call","No answer","Trying to Connect"), a("1","call","Connected","Demo Booked",true), a("2","whatsapp",null,"Interested",true), a("2","call","Connected","Demo Booked"), a("3","call","Connected","Won",true), a("4","note",null,"Demo Done")]);
  ok(n.calls === 4 && n.connected === 3 && n.followUps === 3, "calls, CD and follow-ups counted from the Desk", JSON.stringify(n));
  ok(n.demosBooked === 2 && n.demosDone === 1 && n.orders === 1, "stage moves counted once per lead", JSON.stringify(n));
  ok(JSON.stringify(deskDayNumbers([])) === JSON.stringify({ calls: 0, connected: 0, followUps: 0, demosBooked: 0, demosDone: 0, orders: 0 }), "a quiet day is all zeros");
}

console.log(`sales: ${pass} checks passed${fails.length ? `, ${fails.length} FAILED` : ""}`);
process.exit(fails.length ? 1 : 0);
