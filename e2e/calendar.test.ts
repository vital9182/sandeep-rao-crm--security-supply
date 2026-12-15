// The Google Calendar helper, against a pretend Google (no network).  npx tsx e2e/calendar.test.ts
process.env.GCAL_CLIENT_ID = "id"; process.env.GCAL_CLIENT_SECRET = "secret"; process.env.GCAL_REFRESH_TOKEN = "refresh"; process.env.GCAL_CALENDAR_ID = "primary";
const { calendarConfigured, buildDemoEvent, upsertDemoEvent, deleteDemoEvent, DEMO_MINUTES } = await import("../server/lib/googleCalendar");

let pass = 0; const fails: string[] = [];
const ok = (c: unknown, name: string, extra = "") => { if (c) pass++; else { fails.push(name); console.log("  FAIL", name, extra); } };

const calls: { method: string; url: string; body: any }[] = []; let plan: (c: { method: string; url: string }) => { status: number; json?: any } = () => ({ status: 200, json: {} });
globalThis.fetch = (async (url: any, init: any = {}) => {
  const u = String(url);
  if (u.includes("oauth2.googleapis.com")) { calls.push({ method: "TOKEN", url: u, body: String(init.body) }); return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 }); }
  const c = { method: init.method || "GET", url: u, body: init.body ? JSON.parse(init.body) : null }; calls.push(c);
  const r = plan(c); return new Response(r.status === 204 ? null : JSON.stringify(r.json ?? {}), { status: r.status });
}) as any;

const d = { leadId: "L1", name: "Ravi Kumar", company: "Ravi Traders", phone: "9811111111", email: "ravi@example.com", source: "Meta", formAnswers: "Leads/month: 200", lastNote: "Wants a demo Monday", ownerName: "Pooja", ownerEmail: "pooja@example.com", hostName: "Vital", hostEmail: "vital@example.com", startsAt: new Date("2026-12-07T11:00:00.000Z"), crmUrl: "https://crm.example.com/desk?lead=L1" };

ok(calendarConfigured(), "configured when the three keys are set");
const ev = buildDemoEvent(d);
ok(ev.summary === "Demo: Ravi Kumar (Ravi Traders) · AGENTiX", "title has the lead and company", ev.summary);
ok(ev.start.dateTime === "2026-12-07T11:00:00.000Z" && new Date(ev.end.dateTime).getTime() - new Date(ev.start.dateTime).getTime() === DEMO_MINUTES * 60_000 && ev.start.timeZone === "Asia/Kolkata", "starts at the exact demo time and lasts the demo length");
ok(["Phone: 9811111111", "Email: ravi@example.com", "Salesperson: Pooja", "Demo given by: Vital", "Leads/month: 200", "Wants a demo Monday", "https://crm.example.com/desk?lead=L1"].every((t) => ev.description.includes(t)), "description carries phone, email, people, form answers, latest note and the CRM link");
ok(ev.attendees.map((a) => a.email).join() === "vital@example.com,pooja@example.com" && !ev.attendees.some((a) => a.email === "ravi@example.com"), "the demo giver and the salesperson are invited; the lead is not");
ok(ev.reminders.overrides.map((r) => r.minutes).join() === "60,15" && ev.transparency === "opaque", "reminders at 60 and 15 minutes; shows as busy");
ok(buildDemoEvent({ ...d, ownerEmail: "vital@example.com" }).attendees.length === 1, "the same person is invited once");

plan = (c) => (c.method === "POST" ? { status: 200, json: { id: "ev1", htmlLink: "https://calendar.google.com/e/ev1", hangoutLink: "https://meet.google.com/abc" } } : { status: 200, json: {} });
let r = await upsertDemoEvent(null, d);
const post = calls.find((c) => c.method === "POST")!;
ok(r.created && r.id === "ev1" && r.meet === "https://meet.google.com/abc" && post.url.includes("conferenceDataVersion=1") && post.url.includes("sendUpdates=all") && post.body.conferenceData.createRequest.conferenceSolutionKey.type === "hangoutsMeet", "a new demo creates an event with a Meet link and invites", JSON.stringify(post));
ok(calls.filter((c) => c.method === "TOKEN").length === 1 && String(calls[0].body).includes("grant_type=refresh_token"), "the access token comes from the refresh token (once, then reused)");

calls.length = 0; plan = () => ({ status: 200, json: { id: "ev1", htmlLink: "https://calendar.google.com/e/ev1" } });
r = await upsertDemoEvent("ev1", { ...d, startsAt: new Date("2026-12-08T05:00:00.000Z") });
ok(!r.created && calls[0].method === "PATCH" && calls[0].url.includes("/events/ev1") && calls[0].body.start.dateTime === "2026-12-08T05:00:00.000Z", "a changed demo time moves the same event");

calls.length = 0; plan = (c) => (c.method === "PATCH" ? { status: 404, json: { error: { message: "Not Found" } } } : { status: 200, json: { id: "ev2", htmlLink: "x" } });
r = await upsertDemoEvent("gone", d);
ok(r.created && r.id === "ev2" && calls.map((c) => c.method).join() === "PATCH,POST", "if the event was deleted in Google, a new one is made");

calls.length = 0; plan = (c) => (c.method === "POST" && c.body.conferenceData ? { status: 400, json: { error: { message: "Invalid conference type value" } } } : { status: 200, json: { id: "ev3", htmlLink: "y" } });
r = await upsertDemoEvent(null, d);
ok(r.id === "ev3" && calls.filter((c) => c.method === "POST").length === 2 && !calls.filter((c) => c.method === "POST")[1].body.conferenceData, "if a Meet link cannot be made, the event is still created without it");

plan = () => ({ status: 403, json: { error: { message: "Google Calendar API has not been used in project 1 before or it is disabled." } } });
let msg = ""; try { await upsertDemoEvent(null, d); } catch (e: any) { msg = e.message; }
ok(/has not been used|disabled/.test(msg), "a Google error comes back in plain words", msg);

calls.length = 0; plan = () => ({ status: 204 });
await deleteDemoEvent("ev1");
ok(calls[0].method === "DELETE" && calls[0].url.includes("/events/ev1") && calls[0].url.includes("sendUpdates=all"), "a cancelled demo is deleted and the invitees are told");
plan = () => ({ status: 410, json: {} });
let threw = false; try { await deleteDemoEvent("ev1"); } catch { threw = true; }
ok(!threw, "deleting an event that is already gone is fine");

delete process.env.GCAL_REFRESH_TOKEN;
ok(!calendarConfigured(), "off when a key is missing");
console.log(fails.length ? `calendar: ${pass} passed, ${fails.length} FAILED` : `calendar: ${pass} checks passed`);
process.exit(fails.length ? 1 : 0);
