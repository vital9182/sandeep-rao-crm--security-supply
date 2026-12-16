// The help assistant: understands English, Hindi and Hinglish questions, answers from the person's own
// records, raises requests after a confirmation and links to the right screen. Leave, salary, attendance and request
// flows are plain rules inside this server. Open questions about the business go to the AI service (see ai.ts), which only
// receives a summary of what the person is allowed to see.
import type { Express, NextFunction, Request, RequestHandler, Response } from "express";
import { sql } from "./db.js";
import { approverFor, context, createRequest, decorate, leaveBalance, list } from "./work.js";
import { computePay, PayData } from "../../shared/erp/payroll.js";
import { managersOf } from "../../shared/erp/org.js";
import { aiReply, ChatTurn } from "./ai.js";

type Ctx = Awaited<ReturnType<typeof context>>;
type Lang = "en" | "hi";
type Draft = { kind: string; leaveType?: string; from?: string; to?: string; detail?: string; reason?: string; urgent?: boolean; step?: string };
type Link = { label: string; href: string };
type Chip = { label: string; send: string };
type Reply = { say: string; links?: Link[]; chips?: Chip[]; draft?: Draft | null; created?: boolean };
type Turn = { leader?: boolean; ask?: (text: string) => Promise<string>; c: Ctx; lang: Lang; t: (en: string, hi: string) => string; link: (href: string, en: string, hi: string) => Link[]; chips: () => Chip[] };

// ---------------- Understanding the words ----------------

const has = (text: string, english: string, hindi = "") => new RegExp(`\\b(?:${english})\\b`, "i").test(text) || (!!hindi && new RegExp(hindi).test(text));

const emergency = (s: string) => has(s, "emergency|fire|theft|chori|robbery|attack|weapon|accident|injured|ambulance|bleeding|fight|jhagda|aag lag\\w*", "आग|चोरी|डकैती|हमला|हथियार|दुर्घटना|घायल|एम्बुलेंस|झगड़ा|मारपीट|आपातकाल");
const cancels = (s: string) => /^\s*(cancel|stop|leave it|never ?mind|rehne do|रद्द|रहने दो|कैंसल)\s*[.!]?\s*$/i.test(s);
const says = {
  yes: (s: string) => /^\s*(yes|yep|ok(ay)?|submit|send( it)?|confirm|haan?|ha ji|ji|bhej do|हाँ|हां|जी|ठीक( है)?|भेज दो|सबमिट)([\s,]+(please|submit|send( it)?|bhej do|करो|कर दो|भेज दो|भेजें))?\s*[.!।]?\s*$/i.test(s),
  no: (s: string) => /^\s*(no|nope|nahi|mat bhejo|don'?t( send)?|नहीं|नही|मत भेजो)\s*[.!]?\s*$/i.test(s),
};

/** Which kind of request the words are about. */
function kindOf(s: string): string | null {
  if (has(s, "uniform|dress|vardi|shirt|trouser|pant|shoes?|boots?|cap|belt|jacket|raincoat|sweater|torch|whistle|joota|jute", "वर्दी|यूनिफॉर्म|यूनिफार्म|ड्रेस|शर्ट|पैंट|जूते|जूता|टोपी|बेल्ट|जैकेट|रेनकोट|स्वेटर|टॉर्च")) return "Security dress / uniform";
  if (has(s, "id card|identity card|i ?card", "आई ?कार्ड|पहचान पत्र|आईडी")) return "ID card";
  if (has(s, "over ?time|ot|double duty|extra (duty|shift|hours?)", "ओवरटाइम|डबल ड्यूटी|अतिरिक्त ड्यूटी")) return "Overtime";
  if (has(s, "password|system access|software|app access|log ?in (problem|issue)", "पासवर्ड|लॉगिन")) return "System access";
  if (has(s, "complaint|grievance|harass\\w*|abuse\\w*|shikayat|unfair|misbehav\\w*", "शिकायत|परेशान|बदतमीज़ी|बदसलूकी|उत्पीड़न")) return "Grievance";
  if (has(s, "leave|leaves|chh?utt?i|holiday|day off|sick|fever|bimaar|bimar", "छुट्टी|छुट्टियां|छुट्टियाँ|अवकाश|बीमार|बुखार")) return "Leave";
  if (has(s, "salary|pay|payment|wages|pay ?slip|salary slip|tankh?wah|vetan|pf|esic?", "सैलरी|तनख्वाह|तनख़्वाह|वेतन|पगार|पीएफ|ईएसआई")) return "Salary query";
  return null;
}

const leaveTypeOf = (s: string) =>
  has(s, "sick|fever|ill|unwell|bimaar|bimar|medical", "बीमार|बुखार|तबीयत|सिक") ? "Sick leave"
  : has(s, "earned|annual", "अर्जित|अर्न") ? "Earned leave"
  : has(s, "casual", "कैज़ुअल|कैजुअल|आकस्मिक") ? "Casual leave" : undefined;

const MONTHS = [["jan", "जनवरी"], ["feb", "फ़रवरी|फरवरी"], ["mar", "मार्च"], ["apr", "अप्रैल"], ["may", "मई"], ["jun", "जून"], ["jul", "जुलाई"], ["aug", "अगस्त"], ["sep", "सितंबर|सितम्बर"], ["oct", "अक्टूबर|अक्तूबर"], ["nov", "नवंबर|नवम्बर"], ["dec", "दिसंबर|दिसम्बर"]];
const MONTH_WORD = `(?:${MONTHS.map(([e, h]) => `${e}[a-z]*|${h}`).join("|")})`;
const monthIndex = (word: string) => MONTHS.findIndex(([e, h]) => word.toLowerCase().startsWith(e) || new RegExp(h).test(word));

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const plus = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
const nice = (s: string) => new Date(`${s}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });

/** Dates said in words or numbers. `past` is for things that already happened, such as overtime. */
function datesIn(text: string, past = false): { from?: string; to?: string } {
  const s = text.toLowerCase();
  const today = new Date();
  const found: { at: number; date: Date }[] = [];
  const add = (at: number, date: Date) => found.push({ at, date });
  const inYear = (day: number, month: number) => {
    let d = new Date(today.getFullYear(), month, day);
    if (!past && d < plus(today, -7)) d = new Date(today.getFullYear() + 1, month, day);
    if (past && d > today) d = new Date(today.getFullYear() - 1, month, day);
    return d;
  };
  const each = (re: RegExp, use: (m: RegExpExecArray) => void) => { for (let m = re.exec(s); m; m = re.exec(s)) use(m); };

  // "20 to 22 december"
  const range = new RegExp(`(\\d{1,2})\\s*(?:to|-|se|से)\\s*(\\d{1,2})\\s*(?:th|st|nd|rd)?\\s*(${MONTH_WORD})`).exec(s);
  if (range) return { from: iso(inYear(+range[1], monthIndex(range[3]))), to: iso(inYear(+range[2], monthIndex(range[3]))) };

  each(new RegExp(`(\\d{1,2})\\s*(?:st|nd|rd|th)?\\s*(?:of\\s+)?(${MONTH_WORD})`, "g"), (m) => add(m.index, inYear(+m[1], monthIndex(m[2]))));
  each(new RegExp(`(${MONTH_WORD})\\s+(\\d{1,2})(?!\\d)`, "g"), (m) => add(m.index, inYear(+m[2], monthIndex(m[1]))));
  each(/(?<![\d/])(\d{1,2})[/](\d{1,2})(?![\d/])/g, (m) => +m[2] <= 12 && add(m.index, inYear(+m[1], +m[2] - 1)));
  each(/day after tomorrow|parso|परसों/g, (m) => add(m.index, plus(today, past ? -2 : 2)));
  each(/(?<!day after )\btomorrow\b/g, (m) => add(m.index, plus(today, 1)));
  each(/\bkal\b|कल/g, (m) => add(m.index, plus(today, past ? -1 : 1)));
  each(/\byesterday\b/g, (m) => add(m.index, plus(today, -1)));
  each(/\btoday\b|\baaj\b|आज/g, (m) => add(m.index, today));
  [["sunday", "रविवार"], ["monday", "सोमवार"], ["tuesday", "मंगलवार"], ["wednesday", "बुधवार"], ["thursday", "गुरुवार"], ["friday", "शुक्रवार"], ["saturday", "शनिवार"]].forEach(([en, hi], day) =>
    each(new RegExp(`${en}|${hi}`, "g"), (m) => add(m.index, plus(today, past ? -((today.getDay() - day + 7) % 7 || 7) : (day - today.getDay() + 7) % 7 || 7))));
  if (!found.length) each(/(?<!\d)(\d{1,2})\s*(?:st|nd|rd|th|तारीख|tarikh)/g, (m) => {
    let d = new Date(today.getFullYear(), today.getMonth(), +m[1]);
    if (!past && d < today) d = new Date(today.getFullYear(), today.getMonth() + 1, +m[1]);
    add(m.index, d);
  });

  const dates = found.sort((a, b) => a.at - b.at).map((f) => f.date);
  if (!dates.length) return {};
  const length = /(\d{1,2})\s*(?:days?|din\b|दिन)/.exec(s);
  const last = dates.length > 1 ? dates[dates.length - 1] : length ? plus(dates[0], +length[1] - 1) : dates[0];
  return { from: iso(dates[0]), to: iso(last < dates[0] ? dates[0] : last) };
}

const reasonIn = (s: string) => /(?:\bbecause(?: of)?\b|\breason(?: is)?\b:?|\bkyunki\b|\bkyonki\b|क्योंकि)\s+(.{3,})/i.exec(s)?.[1]?.trim();

// ---------------- Words for the replies ----------------

const KIND_HI: Record<string, string> = { Leave: "छुट्टी", Overtime: "ओवरटाइम", "ID card": "आई कार्ड", "Security dress / uniform": "वर्दी", "System access": "सिस्टम एक्सेस", "Salary query": "सैलरी सवाल", Grievance: "शिकायत" };
const LEAVE_HI: Record<string, string> = { "Earned leave": "अर्जित छुट्टी", "Sick leave": "बीमारी की छुट्टी", "Casual leave": "आकस्मिक छुट्टी" };
const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

// ---------------- Answers ----------------

async function requestLink(x: Turn, r: any): Promise<Link[]> {
  const own = r.personId === x.c.me!.id;
  return x.link(`/services/${own ? "requests" : "approvals"}?open=${r.id}`, `Open ${r.number}`, `${r.number} खोलें`);
}

function statusLine(x: Turn, r: any) {
  const kind = x.lang === "hi" ? KIND_HI[r.kind] ?? r.typeName : r.typeName;
  if (r.status !== "Pending") {
    const last = [...r.steps].reverse().find((s: any) => s.decision);
    const hi: Record<string, string> = { Approved: "मंज़ूर", Rejected: "नामंज़ूर", Withdrawn: "वापस लिया" };
    return `${r.number} · ${kind}: ${x.t(r.status, hi[r.status] ?? r.status)}${last?.decidedByName ? x.t(` by ${last.decidedByName}`, ` (${last.decidedByName})`) : ""}${last?.note ? ` — ${last.note}` : ""}`;
  }
  const late = r.overdueHours ? x.t(`late by ${r.overdueHours}h`, `${r.overdueHours} घंटे देरी`) : x.t(`due ${nice(iso(new Date(r.dueAt)))}`, `${nice(iso(new Date(r.dueAt)))} तक`);
  const up = r.escalatedNames.length ? x.t(`, escalated to ${r.escalatedNames.join(", ")}`, `, आगे भेजा: ${r.escalatedNames.join(", ")}`) : "";
  return `${r.number} · ${kind}: ${x.t(`waiting with ${r.withName}`, `${r.withName} के पास`)} (${late}${up})`;
}

const visible = async (x: Turn): Promise<any[]> => (await list("requests")).map((r) => decorate(x.c, r)).filter((r) => r.canSee).reverse();

async function status(x: Turn, text: string): Promise<Reply> {
  const all = await visible(x);
  const number = /\breq[-\s]?0*(\d+)/i.exec(text);
  if (number) {
    const r = all.find((y) => Number(String(y.number).replace(/\D/g, "")) === +number[1]);
    if (!r) return { say: x.t("I could not find that request, or you are not allowed to see it.", "यह रिक्वेस्ट नहीं मिली, या आप इसे देख नहीं सकते।"), chips: x.chips() };
    return { say: statusLine(x, r), links: await requestLink(x, r) };
  }
  const kind = kindOf(text);
  let mine = all.filter((r) => r.personId === x.c.me!.id);
  if (kind) mine = mine.filter((r) => r.kind === kind);
  if (!mine.length) return { say: x.t("You have not raised any such request yet.", "आपने अभी ऐसी कोई रिक्वेस्ट नहीं भेजी है।"), links: x.link("/services/requests", "My Requests", "मेरी रिक्वेस्ट"), chips: x.chips() };
  const show = [...mine.filter((r) => r.status === "Pending"), ...mine.filter((r) => r.status !== "Pending")].slice(0, 3);
  return { say: [x.t("Here is where your requests stand:", "आपकी रिक्वेस्ट की स्थिति:"), ...show.map((r) => statusLine(x, r))].join("\n"), links: (await Promise.all(show.map((r) => requestLink(x, r)))).flat() };
}

async function approvals(x: Turn): Promise<Reply> {
  const mine = (await visible(x)).filter((r) => r.forMe);
  if (!mine.length) return { say: x.t("Nothing is waiting for your approval.", "आपकी मंज़ूरी के लिए कुछ बाकी नहीं है।") };
  return {
    say: [x.t(`${mine.length} request(s) are waiting for you:`, `${mine.length} रिक्वेस्ट आपकी मंज़ूरी के लिए बाकी हैं:`), ...mine.slice(0, 3).map((r) => `${r.number} · ${r.personName} · ${r.typeName}${r.overdueHours ? x.t(` (late by ${r.overdueHours}h)`, ` (${r.overdueHours} घंटे देरी)`) : ""}`)].join("\n"),
    links: x.link("/services/approvals", "Open Approvals", "मंज़ूरी खोलें"),
  };
}

async function balance(x: Turn): Promise<Reply> {
  const rows = leaveBalance(await list("requests"), x.c.me!.id);
  return {
    say: [x.t("Your leave balance:", "आपकी बची छुट्टियाँ:"), ...rows.map((b) => `${x.t(b.type, LEAVE_HI[b.type])}: ${b.left} ${x.t(`of ${b.total} left`, `बाकी (कुल ${b.total})`)}${b.pending ? x.t(`, ${b.pending} waiting`, `, ${b.pending} मंज़ूरी में`) : ""}`)].join("\n"),
    links: x.link("/services/leave", "Leave Balance", "छुट्टी का हिसाब"),
    chips: [{ label: x.t("Apply for leave", "छुट्टी लें"), send: x.t("Apply for leave", "छुट्टी चाहिए") }],
  };
}

/** Only this person's pay inputs are read. */
async function myPay(id: string) {
  const rows = await sql`select id, collection, data from erp_records where
    collection in ('sites', 'structures', 'lwfRates') or (collection = 'employees' and id = ${id})
    or (collection in ('attendance', 'advances', 'fines', 'damages', 'extraPay') and data->>'employeeId' = ${id})`;
  const data: Record<string, any[]> = { employees: [], sites: [], structures: [], lwfRates: [], attendance: [], advances: [], fines: [], damages: [], extraPay: [] };
  for (const r of rows) data[r.collection].push({ ...r.data, id: r.id });
  return data;
}

const lastMonth = () => { const d = new Date(); return iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)).slice(0, 7); };
const monthName = (m: string, lang: Lang) => new Date(`${m}-01T00:00:00`).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-GB", { month: "long" });

async function salary(x: Turn): Promise<Reply> {
  const data = await myPay(x.c.me!.id);
  const month = lastMonth();
  const links = x.link("/services/documents", "Salary slip", "सैलरी स्लिप");
  const query: Chip = { label: x.t("Raise a salary query", "सैलरी की शिकायत भेजें"), send: x.t("Raise a salary query", "सैलरी सवाल भेजना है") };
  const me = data.employees[0];
  if (!me || !data.attendance.some((a) => a.month === month)) return { say: x.t(`No salary has been worked out for ${monthName(month, x.lang)} yet.`, `${monthName(month, x.lang)} की सैलरी अभी नहीं बनी है।`), links, chips: [query] };
  const p = computePay(data as unknown as PayData, me as any, month);
  const extra = data.extraPay.filter((e) => e.month === month);
  const added = extra.reduce((a, e) => a + Number(e.amount || 0), 0);
  const other = extra.filter((e) => e.type !== "Bonus").reduce((a, e) => a + Number(e.amount || 0), 0);
  const net = p.net + added - (p.structure?.pf ? Math.round(other * 0.12) : 0) - (p.structure?.esic ? Math.ceil(other * 0.0075) : 0);
  const cuts = ([["PF", "PF", p.pf], ["ESIC", "ESIC", p.esic], ["LWF", "LWF", p.lwf], ["Advance", "एडवांस", p.advance], ["Fine", "जुर्माना", p.fine], ["Damage", "नुकसान", p.damage]] as const)
    .filter(([, , v]) => v > 0).map(([en, hi, v]) => `${x.t(en, hi)} ${rupees(v)}`).join(", ");
  return {
    say: x.t(
      `Your ${monthName(month, "en")} salary is ${rupees(net)} in hand.\nDays paid: ${p.paidDays} of ${p.days}${p.absent ? `, absent ${p.absent}` : ""}${p.otHours ? `, OT ${p.otHours}h` : ""}.\nDeductions: ${cuts || "none"}.`,
      `${monthName(month, "hi")} की आपकी हाथ में सैलरी ${rupees(net)} है।\nदिन: ${p.days} में से ${p.paidDays} का भुगतान${p.absent ? `, गैरहाज़िर ${p.absent}` : ""}${p.otHours ? `, ओवरटाइम ${p.otHours} घंटे` : ""}।\nकटौती: ${cuts || "कोई नहीं"}।`),
    links, chips: [query],
  };
}

async function attendance(x: Turn): Promise<Reply> {
  const month = iso(new Date()).slice(0, 7);
  const [row] = await sql`select data from erp_records where collection = 'attendance' and data->>'employeeId' = ${x.c.me!.id} and data->>'month' = ${month}`;
  const marks = Object.values((row?.data.days ?? {}) as Record<string, string>);
  const n = (m: string) => marks.filter((v) => v === m).length;
  if (!marks.length) return { say: x.t("No attendance is marked for you this month yet.", "इस महीने आपकी हाज़िरी अभी नहीं लगी है।"), chips: x.chips() };
  return { say: x.t(`This month: present ${n("P")}, half days ${n("H")}, absent ${n("A")}, weekly off ${n("WO")}, leave ${n("L")}.`, `इस महीने: हाज़िर ${n("P")}, आधा दिन ${n("H")}, गैरहाज़िर ${n("A")}, साप्ताहिक छुट्टी ${n("WO")}, छुट्टी ${n("L")}।`) };
}

async function phones(ids: string[]) {
  const rows = ids.length ? await sql`select id, data->>'phone' as phone from erp_records where id in ${sql(ids)}` : [];
  return new Map(rows.map((r) => [r.id as string, r.phone as string]));
}

async function posting(x: Turn): Promise<Reply> {
  const [row] = await sql`select e.data->>'siteId' as "siteId", s.data->>'name' as site, s.data->>'city' as city from erp_records e
    left join erp_records s on s.id::text = e.data->>'siteId' where e.id = ${x.c.me!.id}`;
  const [order] = await sql`select data from erp_records where collection = 'postingOrders' and data->>'employeeId' = ${x.c.me!.id} order by created_at desc limit 1`;
  const boss = managersOf(x.c.people, x.c.me!.id)[0];
  const phone = boss ? (await phones([boss.id])).get(boss.id) : "";
  const where = row?.site ? `${row.site}${row.city ? `, ${row.city}` : ""}` : x.t("not set", "तय नहीं");
  return {
    say: [x.t(`Your site: ${where}`, `आपकी साइट: ${where}`), order?.data.shift ? x.t(`Shift: ${order.data.shift}`, `शिफ्ट: ${order.data.shift}`) : "",
      boss ? x.t(`You report to ${boss.name} (${boss.designation})${phone ? `, ${phone}` : ""}`, `आपके इंचार्ज: ${boss.name}${phone ? `, ${phone}` : ""}`) : ""].filter(Boolean).join("\n"),
  };
}

async function tasks(x: Turn): Promise<Reply> {
  const mine = (await list("tasks")).filter((t) => t.assigneeId === x.c.me!.id && t.status !== "Done");
  const late = mine.filter((t) => new Date(t.due).getTime() < Date.now()).length;
  return {
    say: mine.length ? [x.t(`You have ${mine.length} open task(s), ${late} late:`, `आपके ${mine.length} काम बाकी हैं, ${late} लेट:`), ...mine.slice(0, 4).map((t) => `• ${t.title}`)].join("\n") : x.t("You have no open tasks.", "आपका कोई काम बाकी नहीं है।"),
    links: x.link("/tasks/board", "Task Board", "काम की सूची"),
  };
}

async function training(x: Turn): Promise<Reply> {
  const [courses, progress] = await Promise.all([list("courses"), list("progress")]);
  const left = courses.filter((c) => c.mandatory && (!c.audience || c.audience === "Everyone" || c.audience === x.c.me!.division) && !progress.some((p) => p.courseId === c.id && p.personId === x.c.me!.id && p.passedAt));
  return {
    say: left.length ? [x.t(`${left.length} mandatory training(s) to finish:`, `${left.length} ज़रूरी ट्रेनिंग बाकी हैं:`), ...left.map((c) => `• ${c.title}`)].join("\n") : x.t("All your mandatory training is complete.", "आपकी सारी ज़रूरी ट्रेनिंग पूरी है।"),
    links: x.link("/learning/mine", "My Learning", "मेरी ट्रेनिंग"),
  };
}

async function urgent(x: Turn, text: string): Promise<Reply> {
  const chain = managersOf(x.c.people, x.c.me!.id).slice(0, 2);
  const numbers = await phones(chain.map((p) => p.id));
  return {
    say: [x.t("If anyone is in danger, call 112 now.", "अगर किसी को खतरा है तो अभी 112 पर कॉल करें।"), ...chain.map((p) => `${x.t("Then call", "फिर कॉल करें")}: ${p.name} (${p.designation}) ${numbers.get(p.id) ?? ""}`),
      x.t("This chat does not alert anyone by itself.", "यह चैट अपने-आप किसी को खबर नहीं करती।")].join("\n"),
    chips: [{ label: x.t("Log an urgent report", "तुरंत रिपोर्ट दर्ज करें"), send: x.t("Log an urgent report", "रिपोर्ट दर्ज करें") }],
    draft: { kind: "Grievance", urgent: true, reason: `URGENT: ${text}`.slice(0, 500), step: "offer" },
  };
}

// ---------------- Raising a request ----------------

async function collect(x: Turn, d: Draft): Promise<Reply> {
  const cancel: Chip = { label: x.t("Cancel", "रद्द करें"), send: x.t("Cancel", "रद्द") };
  const ask = (step: string, en: string, hi: string, chips: Chip[] = []): Reply => ({ say: x.t(en, hi), draft: { ...d, step }, chips: [...chips, cancel] });
  const day = (en: string, hi: string): Chip => ({ label: x.t(en, hi), send: x.t(en, hi) });

  if (d.kind === "Leave") {
    const rows = leaveBalance(await list("requests"), x.c.me!.id);
    if (!d.leaveType) return ask("leaveType", "Which leave do you need?", "कौन सी छुट्टी चाहिए?", rows.map((b) => ({ label: `${x.t(b.type, LEAVE_HI[b.type])} (${b.left})`, send: x.t(b.type, LEAVE_HI[b.type]) })));
    if (!d.from) return ask("from", "From which date? You can say “tomorrow” or “20 to 22 December”.", "किस तारीख से? जैसे “कल” या “20 से 22 दिसंबर”।", [day("Today", "आज"), day("Tomorrow", "कल")]);
    if (!d.reason) return ask("reason", "What is the reason?", "छुट्टी की वजह क्या है?");
  } else {
    if (d.kind === "Overtime") {
      if (!d.from) return ask("from", "Which date did you work the extra hours?", "आपने किस तारीख को अतिरिक्त काम किया?", [day("Today", "आज"), day("Yesterday", "बीता कल")]);
      if (!d.detail) return ask("detail", "How many extra hours?", "कितने घंटे अतिरिक्त काम किया?", ["4", "8", "12"].map((h) => ({ label: h, send: h })));
    }
    if (d.kind === "Security dress / uniform" && !d.detail) return ask("detail", "Which items and what size?", "कौन सा सामान और कौन सा साइज़ चाहिए?");
    if (!d.reason) return ask("reason", "Please tell me the problem in a line or two.", "कृपया अपनी समस्या एक-दो लाइन में बताइए।");
  }

  const types = await list("requestTypes");
  const type = types.find((t) => t.kind === d.kind);
  if (!type) return { say: x.t("This request type is not set up yet. Ask HR.", "यह रिक्वेस्ट अभी चालू नहीं है। HR से बात करें।"), draft: null };
  const route = type.steps.map((s: any) => approverFor(x.c, x.c.me!, s.to)?.name).filter(Boolean);
  const open = (await visible(x)).find((r) => r.personId === x.c.me!.id && r.kind === d.kind && r.status === "Pending");
  const lines = [
    x.t("Please check:", "कृपया जाँच लें:"),
    `${x.t(type.name, KIND_HI[d.kind] ?? type.name)}${d.leaveType ? ` · ${x.t(d.leaveType, LEAVE_HI[d.leaveType])}` : ""}`,
    d.from ? `${x.t("Date", "तारीख")}: ${nice(d.from)}${d.to && d.to !== d.from ? ` → ${nice(d.to)}` : ""}` : "",
    d.detail ? `${x.t("Details", "विवरण")}: ${d.detail}` : "",
    `${x.t("Reason", "वजह")}: ${d.reason}`,
    route.length ? `${x.t("Goes to", "जाएगी")}: ${route.join(" → ")}` : "",
    open ? x.t(`Note: ${open.number} of this kind is already open.`, `ध्यान दें: ${open.number} पहले से खुली है।`) : "",
  ];
  return {
    say: lines.filter(Boolean).join("\n"), draft: { ...d, step: "confirm" },
    links: open ? await requestLink(x, open) : undefined,
    chips: [{ label: x.t("Submit", "भेजें"), send: x.t("Yes, submit", "हाँ, भेज दो") }, cancel],
  };
}

/** Fills whatever the words contain into a new or open request. */
function fill(d: Draft, text: string): Draft {
  const next = { ...d };
  if (next.kind === "Leave") {
    next.leaveType = leaveTypeOf(text) ?? next.leaveType;
    const when = datesIn(text);
    if (when.from) Object.assign(next, when);
    next.reason = next.reason || reasonIn(text);
  }
  if (next.kind === "Overtime") {
    const when = datesIn(text, true);
    if (when.from) Object.assign(next, { from: when.from, to: when.from });
    const hours = /(\d{1,2})\s*(?:hours?|hrs?|ghant\w*|घंटे|घंटा)/i.exec(text);
    if (hours) next.detail = `${hours[1]} hours`;
  }
  return next;
}

const words = (s: string) => s.trim().split(/\s+/).length;

function start(kind: string, text: string): Draft {
  let d = fill({ kind }, text);
  // A described problem is already the reason: no need to ask again
  const bare = /^\s*(raise|apply|i (want|need)( to)?( raise| apply)?)\b/i.test(text) || /(भेजना|करना) है\s*$/.test(text);
  if (kind !== "Leave" && !bare && words(text) >= 3) d = { ...d, reason: text.trim().slice(0, 500) };
  if (kind === "ID card") d.detail = has(text, "lost|kho|damaged|broken|replace\\w*", "खो|टूट|खराब") ? "Replacement" : has(text, "new|naya", "नया") ? "New card" : undefined;
  return d;
}

/** Open questions: the AI answers from a summary of what this person may see. If it is unreachable, the person gets the usual menu. */
async function aiSay(x: Turn, text: string): Promise<Reply> {
  try { return { say: await x.ask!(text), chips: x.chips() }; }
  catch (e: any) {
    console.error("assistant ai:", e.message);
    return { say: x.t("I could not reach my thinking service just now. You can still ask about your leave, salary, attendance or requests.", "अभी मैं जवाब नहीं ढूँढ पा रहा। आप छुट्टी, सैलरी, हाज़िरी या रिक्वेस्ट के बारे में पूछ सकते हैं।"), chips: x.chips() };
  }
}

async function answer(x: Turn, text: string, draft: Draft | null): Promise<Reply> {
  if (draft && cancels(text)) return { say: x.t("Okay, I have not sent anything.", "ठीक है, कुछ नहीं भेजा गया।"), draft: null, chips: x.chips() };
  if (draft) {
    const step = draft.step;
    if (step === "confirm" && says.no(text)) return { say: x.t("Okay, I have not sent anything.", "ठीक है, कुछ नहीं भेजा गया।"), draft: null, chips: x.chips() };
    if (step === "confirm" && says.yes(text)) {
      const types = await list("requestTypes");
      const type = types.find((t) => t.kind === draft.kind);
      try {
        const made = await createRequest(x.c, { ...draft, typeId: type?.id, to: draft.to ?? draft.from });
        return {
          say: x.t(`Done. Your request ${made.number} has gone to ${made.withName}. Ask me “status” at any time.`, `हो गया। आपकी रिक्वेस्ट ${made.number} ${made.withName} के पास भेज दी गई है। कभी भी “स्थिति” पूछें।`),
          links: await requestLink(x, { ...made, personId: x.c.me!.id }), draft: null, created: true,
        };
      } catch (e: any) {
        // A rule refused it (for example not enough balance): say why and let them change it
        return { say: e.message, draft: { ...draft, from: undefined, to: undefined, leaveType: undefined, step: "leaveType" }, chips: [{ label: x.t("Try again", "फिर से"), send: x.t("Apply for leave", "छुट्टी चाहिए") }, { label: x.t("Cancel", "रद्द करें"), send: x.t("Cancel", "रद्द") }] };
      }
    }
    if (step === "offer" && /report|रिपोर्ट|दर्ज/i.test(text)) return collect(x, draft);
    if (step === "reason" && !emergency(text)) return collect(x, { ...draft, reason: text.trim().slice(0, 500) });
    if (step === "detail" && !emergency(text) && !has(text, "status|balance")) return collect(x, { ...draft, detail: draft.kind === "Overtime" ? `${text.match(/\d+/)?.[0] ?? text} hours` : text.trim().slice(0, 200) });
    if (step === "leaveType" || step === "from" || step === "confirm") {
      const next = fill(draft, text);
      // Hindi names on the buttons
      for (const [type, hi] of Object.entries(LEAVE_HI)) if (text.includes(hi)) next.leaveType = type;
      if (JSON.stringify(next) !== JSON.stringify(draft)) return collect(x, next);
    }
  }

  if (emergency(text)) return urgent(x, text);
  const kind = kindOf(text);
  // A manager asking "how many guards are absent" means the company or branch, not their own attendance
  const wide = /kitne|how many|guards?\b|staff|employees?|sites?\b|clients?|company|total|overall|everyone|sab\b|log\b|कितने|गार्ड|स्टाफ|साइट|क्लाइंट|कंपनी|कुल|लोग/i;
  if (!kind && x.leader && x.ask && wide.test(text) && !/\bmy\b|मेरा|मेरी|\bme\b|\bmer[ai]\b/i.test(text)) return aiSay(x, text);
  const businessy = /(business|revenue|billing|billed|margin|profit|loss|forecast|predict|trend|overdue|collect\w*|owe|clients?|customers?|sites?|cover\w*|short.?staff\w*|headcount|how (are|is|many|much)|summary|brief\w*|insight|why|compare|should i|what should|plan|kitna|kaisa|haal)|क्लाइंट|बिल|मुनाफ़ा|घाटा|कलेक्शन|बकाया|साइट|कितने|कारोबार|योजना/i;
  if (!kind && x.ask && businessy.test(text) && !/\bmy\b|मेरा|मेरी|\bme\b/i.test(text)) return aiSay(x, text);
  if (!kind && has(text, "training|course|quiz", "ट्रेनिंग|प्रशिक्षण|कोर्स")) return training(x);
  if (!kind && has(text, "tasks?|my work|kaam", "काम|टास्क") && !/\breq/i.test(text)) return tasks(x);
  if (/\breq[-\s]?\d/i.test(text) || has(text, "status|track|where is|kahan|kya hua|pending", "स्थिति|स्टेटस|कहाँ|कहां|क्या हुआ")) {
    if (has(text, "approv\\w*|waiting for me", "मंज़ूरी|मंजूरी") && !kind) return approvals(x);
    return status(x, text);
  }
  if (has(text, "approvals?|to approve|waiting for me", "मंज़ूरी|मंजूरी")) return approvals(x);
  if (kind === "Leave" && has(text, "balance|how many|left|remaining|kitni|bachi", "कितनी|बची|बाकी")) return balance(x);
  if (has(text, "attendance|present|absent|haziri|hajri", "हाज़िरी|हाजिरी|उपस्थिति")) return attendance(x);
  if (has(text, "my site|where.*duty|duty (place|site|kahan)|posting|shift|supervisor|manager|incharge", "साइट|ड्यूटी कहाँ|शिफ्ट|सुपरवाइज़र|इंचार्ज") && !kind) return posting(x);
  if (kind === "Salary query") {
    const raising = has(text, "raise|query|complaint|not (received|credited|paid|come)|nahi (aayi|mili|aaya)|wrong|galat", "नहीं (आई|आयी|मिली|आया)|गलत|भेजना");
    return raising ? collect(x, start(kind, text)) : salary(x);
  }
  if (kind) return collect(x, start(kind, text));
  if (has(text, "problem|issue|help me with|not working|samasya|dikkat", "समस्या|दिक्कत|परेशानी")) return collect(x, start("Grievance", text));

  const greeting = has(text, "hi|hello|hey|namaste|help|thanks?|thank you", "नमस्ते|मदद|धन्यवाद|शुक्रिया");
  if (!greeting && x.ask) return aiSay(x, text);
  return {
    say: greeting
      ? x.t("Hello! I can check your leave, salary, attendance and request status, or raise a request for you.", "नमस्ते! मैं आपकी छुट्टी, सैलरी, हाज़िरी और रिक्वेस्ट की स्थिति बता सकता हूँ, या आपके लिए रिक्वेस्ट भेज सकता हूँ।")
      : x.t("I did not understand that. Choose one of these, or say “I have a problem” and I will send it to your manager.", "मैं यह समझ नहीं पाया। नीचे से चुनें, या “मुझे समस्या है” कहें, मैं आपके इंचार्ज को भेज दूँगा।"),
    chips: x.chips(), draft: greeting ? null : draft,
  };
}

export function registerAssistant(app: Express, guard: RequestHandler) {
  app.post("/api/assistant", guard, (req: Request & { user?: any }, res: Response, next: NextFunction) => {
    (async () => {
      const text = String(req.body?.text ?? "").trim().slice(0, 500);
      // Hindi typed or spoken gets a Hindi reply even if the switch is on English
      const lang: Lang = req.body?.lang === "hi" || /[ऀ-ॿ]/.test(text) ? "hi" : "en";
      const c = await context(req);
      const t = (en: string, hi: string) => (lang === "hi" ? hi : en);
      if (!c.me) return res.json({ say: t("This login is not linked to an employee, so I cannot look up your records. Sign in as an employee.", "यह लॉगिन किसी कर्मचारी से जुड़ा नहीं है।"), draft: null });
      if (!text) return res.json({ say: t("Please type or say something.", "कुछ लिखें या बोलें।") });
      // Only link to screens this person can actually open
      const link = (href: string, en: string, hi: string): Link[] => (req.user.access.includes(href.split("?")[0].slice(1).replace("/", ".")) ? [{ label: t(en, hi), href }] : []);
      const chips = () => ([["Leave balance", "बची छुट्टी"], ["Apply for leave", "छुट्टी चाहिए"], ["My request status", "रिक्वेस्ट की स्थिति"], ["My salary", "मेरी सैलरी"], ["I need uniform", "वर्दी चाहिए"], ["I have a problem", "मुझे समस्या है"]] as const).map(([en, hi]) => ({ label: t(en, hi), send: t(en, hi) }));
      const draft = req.body?.draft && typeof req.body.draft.kind === "string" ? (req.body.draft as Draft) : null;
      const history: ChatTurn[] = Array.isArray(req.body?.history) ? req.body.history.filter((h: any) => (h?.role === "user" || h?.role === "assistant") && typeof h.content === "string").slice(-8) : [];
      const ask = (q: string) => aiReply(req, q, lang, history);
      const leader = req.user.isAdmin || req.user.access.some((k: string) => k === "operations.coverage" || k === "billing.profit");
      const reply = await answer({ ask, leader, c, lang, t, link, chips }, text, draft);
      res.json({ ...reply, lang, draft: reply.draft === undefined ? draft : reply.draft });
    })().catch(next);
  });
}
