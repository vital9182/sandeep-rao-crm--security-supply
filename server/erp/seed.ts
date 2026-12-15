// Creates the demo tables and fills them with made-up sample data.
//   npm run demo:seed    first time (does nothing if data is already there)
//   npm run demo:reset   wipe the demo tables and start again
import { sql, hashPassword } from "./db.js";
import fs from "fs";
import { randomUUID } from "crypto";
import { BUSINESS_SCREEN_KEYS, BRANCHES, COMPANIES, DESIGNATIONS, NUMBERED } from "../../shared/erp/modules.js";
import { LEAVE_TYPES, Person } from "../../shared/erp/org.js";
import { approverFor } from "./work.js";
import { SAMPLE_MIN_WAGES } from "../../shared/erp/extras.js";

export const DEMO_PASSWORD = "Demo@2026";

async function main() {
await sql.unsafe(fs.readFileSync("db/demo/schema.sql", "utf8"));
const [{ count }] = await sql`select count(*)::int as count from erp_records`;
if (count && !process.argv.includes("--reset")) {
  console.log(`Demo data already present (${count} records). Use "npm run demo:reset" to start again.`);
  await sql.end();
  return;
}

type Rec = { id: string; collection: string; data: Record<string, any>; created_at: Date };
const records: Rec[] = [];
let tick = Date.now() - 1_000_000;
function add(collection: string, data: Record<string, any>, createdAt?: Date) {
  const id = randomUUID();
  records.push({ id, collection, data, created_at: createdAt ?? new Date(tick++) });
  return { ...data, id } as any;
}
const counters: Record<string, number> = {};
const num = (c: string) => `${NUMBERED[c].prefix}-${String((counters[c] = (counters[c] ?? 0) + 1)).padStart(4, "0")}`;

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const now = new Date();
const day = (offset: number) => { const d = new Date(now); d.setDate(d.getDate() + offset); return iso(d); };
const month = (offset: number) => iso(new Date(now.getFullYear(), now.getMonth() + offset, 1)).slice(0, 7);
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = <T,>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
const [SHIELD, CLEAN] = COMPANIES;

// ---- Customers and sites ----
const STATE: Record<string, string> = { Gurugram: "Haryana", Noida: "Uttar Pradesh", Bhiwadi: "Rajasthan" };
const CENTRE: Record<string, [number, number]> = { Gurugram: [28.459, 77.045], Noida: [28.57, 77.36], Bhiwadi: [28.205, 76.86] };
const GST: Record<string, string> = { Gurugram: "06", Noida: "09", Bhiwadi: "08" };
const PIN: Record<string, string> = { Gurugram: "122001", Noida: "201301", Bhiwadi: "301019" };
const customers: any[] = [];
const sites: any[] = [];
const client = (company: string, name: string, contact: string, branch: string, siteNames: string[], openingBalance = 0) => {
  const c = add("customers", {
    company, name, contact, phone: `98100${10000 + records.length}`, email: `accounts@${name.split(" ")[0].toLowerCase()}.example`,
    gstin: `${GST[branch]}ABCDE${1000 + records.length}F1Z5`, address: `${branch} - ${PIN[branch]}`, state: STATE[branch], openingBalance,
  });
  customers.push(c);
  for (const siteName of siteNames) {
    const n = sites.length;
    sites.push(add("sites", {
      company, customerId: c.id, name: siteName, city: branch, state: STATE[branch], address: `${siteName}, ${branch}`, branch, zone: branch === "Noida" ? "East" : branch === "Bhiwadi" ? "South" : "Central",
      group: branch === "Gurugram" ? "Group A" : "Group B", pfCode: "GNGGN0012345", esicCode: branch === "Gurugram" ? "69000123450000999" : "69000777770000999",
      invoiceBatch: siteNames.length > 1 ? "Combined with other sites of the client" : "Separate bill for this site",
      lat: CENTRE[branch][0] + ((n * 37) % 11 - 5) * 0.006, lng: CENTRE[branch][1] + ((n * 53) % 11 - 5) * 0.006,
    }));
  }
};
client(SHIELD, "Orbit Tech Park", "Ramesh Iyer", "Gurugram", ["Orbit Tower A", "Orbit Tower B", "Orbit Tower C", "Orbit Basement Parking"], 45000);
client(SHIELD, "Lotus Hospitals", "Dr. Kavya Menon", "Gurugram", ["Lotus Main Hospital", "Lotus Diagnostics", "Lotus Cancer Centre"]);
client(SHIELD, "Greenfield Residency", "Suresh Bansal", "Gurugram", ["Greenfield Towers", "Greenfield Villas", "Greenfield Club"], 12500);
client(CLEAN, "Zenith Mall", "Vikram Shah", "Gurugram", ["Zenith Mall Sector 29", "Zenith Mall Golf Course Road"], 30000);
client(SHIELD, "Aravali Auto Components", "Naveen Khanna", "Gurugram", ["Aravali Plant Manesar", "Aravali Warehouse Manesar", "Aravali R&D Centre"]);
client(CLEAN, "Bluebell International School", "Anita George", "Gurugram", ["Bluebell Campus", "Bluebell Junior Wing"]);
client(SHIELD, "Meridian Corporate Centre", "Farhan Ali", "Gurugram", ["Meridian Block 1", "Meridian Block 2", "Meridian Block 3"]);
client(SHIELD, "Nova Data Centre", "Priyanka Sen", "Noida", ["Nova DC Sector 62", "Nova DC Sector 132", "Nova Office Sector 16"]);
client(CLEAN, "Sterling Business Park", "Gaurav Mittal", "Noida", ["Sterling Tower East", "Sterling Tower West", "Sterling Food Court"]);
client(SHIELD, "Harbour Cold Storage", "Peter D'Souza", "Noida", ["Harbour Unit Phase 2", "Harbour Unit Ecotech"]);
client(SHIELD, "Sunrise Apartments", "Neha Kapoor", "Noida", ["Sunrise Sector 75", "Sunrise Sector 137"]);
client(SHIELD, "Vertex Pharma", "Sanjay Gupta", "Bhiwadi", ["Vertex Plant 1", "Vertex Plant 2", "Vertex Stores"]);
client(SHIELD, "Metro Logistics", "Imran Qureshi", "Bhiwadi", ["Metro Warehouse Bhiwadi", "Metro Yard Tapukara"]);
client(CLEAN, "Kesar Foods", "Ritu Jain", "Bhiwadi", ["Kesar Processing Unit", "Kesar Office"]);
// Our own offices: office staff are posted here. It has no client, so it is never billed.
const headOffice = add("sites", { company: SHIELD, name: "Head Office", city: "Gurugram", state: "Haryana", address: "Plot 12, Sector 44, Gurugram", branch: "Gurugram", zone: "Central", group: "Group A", pfCode: "GNGGN0012345", esicCode: "69000123450000999", lat: 28.452, lng: 77.072 });
const cleaning = (s: any) => s.company === CLEAN;

// ---- Salary rules ----
const PAY: Record<string, [number, number, number, number]> = {
  "Security Guard": [11000, 3000, 2000, 500], "Head Guard": [12500, 3200, 2200, 800], Gunman: [15000, 3500, 2500, 1500], Supervisor: [16000, 3500, 3000, 1500],
  "Field Officer": [20000, 4000, 5000, 2000], "Housekeeping Staff": [10500, 2800, 1800, 400], "QRT Driver": [13000, 3200, 2200, 600], "Office Executive": [18000, 4000, 4000, 2000],
  Telecaller: [15000, 3500, 3000, 500], Manager: [40000, 8000, 16000, 6000], "Branch Manager": [48000, 9000, 19000, 8000], "Associate Director": [90000, 15000, 36000, 14000], "Managing Director": [150000, 25000, 60000, 25000], "Chief Executive Officer": [200000, 30000, 80000, 40000],
};
const BILL_RATE: Record<string, number> = { "Security Guard": 22000, "Head Guard": 25000, Gunman: 32000, Supervisor: 30000, "Field Officer": 38000, "Housekeeping Staff": 19500, "QRT Driver": 27000, "Office Executive": 30000, Telecaller: 24000, Manager: 65000, "Branch Manager": 80000, "Associate Director": 0, "Managing Director": 0, "Chief Executive Officer": 0 };

// ---- People: management and office first, then site staff ----
const FIRST = ["Ravi", "Lakshmi", "Mohan", "Priya", "Imran", "Sunita", "Kiran", "Deepak", "Fatima", "Suraj", "Geeta", "Arjun", "Meena", "Naresh", "Shanti", "Mukesh", "Rekha", "Vijay", "Pawan", "Kavita", "Sonu", "Manju", "Ashok", "Ritu", "Harpal", "Seema", "Dinesh", "Anita", "Sukhbir", "Pooja", "Rakesh", "Neelam", "Jitender", "Kamla", "Yogesh", "Sarita", "Balwan", "Usha", "Satish", "Babita", "Nitin", "Mamta", "Parveen"];
const FEMALE = new Set(["Lakshmi", "Priya", "Sunita", "Fatima", "Geeta", "Meena", "Shanti", "Rekha", "Kavita", "Manju", "Ritu", "Seema", "Anita", "Pooja", "Neelam", "Kamla", "Sarita", "Usha", "Babita", "Mamta"]);
const LAST = ["Kumar", "Sharma", "Yadav", "Singh", "Chauhan", "Tanwar", "Verma", "Saini", "Gupta", "Khan", "Rana", "Malik", "Dahiya", "Bhati", "Meena", "Jangra", "Rawat", "Mishra", "Pandey", "Sheikh", "Tyagi", "Nagar", "Gurjar", "Thakur", "Joshi", "Kaushik", "Solanki", "Pal", "Choudhary"];
let nameIndex = 0;
const personName = () => { const n = nameIndex++; return `${FIRST[n % FIRST.length]} ${LAST[(n + Math.floor(n / FIRST.length) * 7) % LAST.length]}`; };
const employees: any[] = [];
// A simple initials portrait, so lists and ID cards show a photo without needing real pictures
const AVATAR_COLOURS = ["#2563eb", "#0d9488", "#c2410c", "#7c3aed", "#be185d", "#15803d", "#b45309", "#0369a1"];
function avatar(name: string, n: number) {
  const initials = name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 150"><rect width="120" height="150" fill="${AVATAR_COLOURS[n % AVATAR_COLOURS.length]}"/><circle cx="60" cy="52" r="24" fill="#fff" fill-opacity=".85"/><path d="M14 150c0-34 20-54 46-54s46 20 46 54z" fill="#fff" fill-opacity=".85"/><text x="60" y="144" font-family="Arial" font-size="20" font-weight="700" fill="#fff" text-anchor="middle">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
function hire(name: string, designation: string, division: string, site: any, reportsTo: any) {
  const n = employees.length;
  const office = !["Security Guard", "Head Guard", "Gunman", "Supervisor", "Housekeeping Staff", "QRT Driver"].includes(designation);
  const e = add("employees", {
    company: site.company, code: num("employees"), name, designation, division, branch: site.branch, reportsTo: reportsTo?.id ?? "", siteId: site.id,
    photo: n < 80 ? avatar(name, n) : undefined, // management and the first sites get sample photos
    category: office ? "White collar" : "Blue collar", phone: `98990${String(10000 + n)}`, dob: `19${75 + (n % 25)}-0${1 + (n % 9)}-1${n % 9}`,
    gender: FEMALE.has(name.split(" ")[0]) ? "Female" : "Male", address: `H.No ${10 + (n % 300)}, ${site.city}, ${site.state}`,
    bankName: pick(["State Bank of India", "HDFC Bank", "Punjab National Bank"]), account: `5010${String(1000000 + n * 137)}`, ifsc: "SBIN0012345",
    aadhaar: `XXXX-XXXX-${1000 + (n % 9000)}`, pan: `ABCPD${1000 + (n % 9000)}K`, uan: `1009${String(10000000 + n)}`, esicNo: `69${String(10000000 + n)}`,
    doj: n % 97 === 40 ? day(-3 - (n % 20)) : n % 3 === 0 ? day(-(40 + ((n * 11) % 500))) : `202${1 + (n % 5)}-0${1 + (n % 9)}-15`, status: "Active",
    qualification: office ? "Graduate" : pick(["10th pass", "Intermediate", "Graduate"]), policeStatus: n % 17 === 7 ? "Pending" : "Verified",
    // a few expired or about to expire, so the Expiry Alerts screen has something to show
    policeValidTill: day(n % 11 === 3 ? -(5 + (n % 20)) : n % 7 === 2 ? 8 + (n % 40) : 200 + (n % 300)),
    licenceValidTill: ["Gunman", "Head Guard"].includes(designation) ? day(n % 5 === 1 ? 12 + (n % 15) : 150 + (n % 400)) : undefined,
    family: [{ name: `${pick(FIRST)} ${name.split(" ")[1]}`, relation: "Spouse" }], idProofs: [{ type: "Aadhaar", number: `XXXX-XXXX-${1000 + (n % 9000)}` }],
  });
  employees.push(e);
  return e;
}
const at = (branch: string) => ({ ...headOffice, branch });
const ceo = hire("Devendra Rathore", "Chief Executive Officer", "Top Management", headOffice, null);
const md = hire("Vikram Malhotra", "Managing Director", "Top Management", headOffice, ceo);
const ad = hire("Neha Sethi", "Associate Director", "Associate Director", headOffice, md);
const bm = hire("Sanjay Yadav", "Branch Manager", "Operations", headOffice, ad);
const bmBhiwadi = hire("Mahender Chauhan", "Branch Manager", "Operations", at("Bhiwadi"), ad);
const officers = [
  ...["Rajesh Kumar", "Anil Tomar", "Salman Khan"].map((n) => hire(n, "Field Officer", "Operations", headOffice, bm)),
  ...["Deepak Tyagi", "Rohit Bhati"].map((n) => hire(n, "Field Officer", "Operations", at("Noida"), bm)),
  ...["Karan Shekhawat", "Vijay Meena"].map((n) => hire(n, "Field Officer", "Operations", at("Bhiwadi"), bmBhiwadi)),
];
const crmHead = hire("Pooja Arora", "Manager", "CRM & Support", headOffice, ad);
hire("Nidhi Rawat", "Office Executive", "CRM & Support", headOffice, crmHead);
const bdExec = hire("Amit Bansal", "Office Executive", "Business Development", at("Noida"), ad);
const telecaller = hire("Simran Kaur", "Telecaller", "Business Development", headOffice, bdExec);
const marketing = hire("Isha Verma", "Office Executive", "Digital Marketing", headOffice, ad);
const gem = hire("Manoj Gupta", "Office Executive", "GeM & Tenders", headOffice, ad);
const hrHead = hire("Swathi Nair", "Manager", "HR & Admin", headOffice, ad);
const hrExec = hire("Aarti Sharma", "Office Executive", "HR & Admin", headOffice, hrHead);
hire("Sunil Joshi", "Office Executive", "HR & Admin", headOffice, hrHead);
const drivers = ["Balraj Singh", "Sandeep Dahiya", "Firoz Sheikh"].map((n) => hire(n, "QRT Driver", "HR & Admin", headOffice, hrHead));
const accHead = hire("Ritesh Agarwal", "Manager", "Accounts & Finance", headOffice, ad);
const accExec = hire("Komal Jain", "Office Executive", "Accounts & Finance", headOffice, accHead);

// Each branch's sites are shared between its field officers; site staff report to the site supervisor
const supervisors: any[] = [];
const officerOf = new Map<string, any>();
const turn: Record<string, number> = {};
const perSite = Math.floor((1200 - employees.length) / sites.length);
sites.forEach((s) => {
  const mine = officers.filter((o) => employees.find((e) => e.id === o.id)!.branch === s.branch);
  turn[s.branch] = (turn[s.branch] ?? -1) + 1;
  const officer = mine[turn[s.branch] % mine.length];
  officerOf.set(s.id, officer);
  const supervisor = hire(personName(), "Supervisor", "Operations", s, officer);
  supervisors.push(supervisor);
  for (let i = 1; i < perSite; i++) {
    const designation = cleaning(s) ? (i === 1 ? "Office Executive" : "Housekeeping Staff") : i <= 2 ? "Head Guard" : i === 3 ? "Gunman" : "Security Guard";
    hire(personName(), designation, "Operations", s, supervisor);
  }
});
for (const site of sites.concat([headOffice])) {
  for (const designation of Array.from(new Set(employees.filter((e) => e.siteId === site.id).map((e) => e.designation as string)))) {
    const [basic, da, hra, other] = PAY[designation];
    add("structures", { company: site.company, siteId: site.id, designation, basic, da, hra, other, pf: true, esic: true, otMultiplier: 2, bonusPct: 8.33 });
  }
}
employees.push(add("employees", { company: SHIELD, code: num("employees"), name: "Harish Verma", designation: "Security Guard", division: "Operations", branch: "Gurugram", siteId: sites[3].id, category: "Blue collar", phone: "9899099999", gender: "Male", doj: "2025-02-01", status: "Left", dol: day(-25), leftReason: "Resigned", address: "Gurugram", uan: "100900099999" }));
const guard = employees.find((e) => e.siteId === sites[0].id && e.designation === "Security Guard")!;
const supervisor = supervisors[0];

// ---- Attendance: two full months and this month up to today ----
const WEAK_SITES = new Set([sites[2].id, sites[11].id, sites[26].id]); // short-staffed today, to show on the coverage screen
for (const offset of [-2, -1, 0]) {
  const m = month(offset);
  const [y, mm] = m.split("-").map(Number);
  const last = offset === 0 ? now.getDate() : new Date(y, mm, 0).getDate(); // this month includes today
  if (!last) continue;
  for (const e of employees.filter((x) => x.status === "Active")) {
    const days: Record<string, string> = {}, ot: Record<string, number> = {};
    if (String(e.doj) > `${m}-${pad(last)}`) continue; // not joined yet that month
    for (let d = 1; d <= last; d++) {
      if (`${m}-${pad(d)}` < String(e.doj)) continue; // days before joining
      if (new Date(y, mm - 1, d).getDay() === 0) { days[d] = "WO"; continue; }
      const r = rand();
      if (offset === 0 && d === now.getDate()) {
        // Today is still being marked: a few sites are short-staffed and some people are not marked yet
        if (e.id === guard.id) continue; // the demo guard checks in live
        const weak = WEAK_SITES.has(e.siteId);
        const r2 = rand();
        if (r2 < (weak ? 0.30 : 0.03)) days[d] = "A"; else if (r2 < (weak ? 0.34 : 0.05)) days[d] = "L"; else if (r2 < (weak ? 0.40 : 0.08)) continue; else days[d] = "P";
        continue;
      }
      days[d] = r < 0.04 ? "A" : r < 0.06 ? "H" : r < 0.08 ? "L" : "P";
      if (days[d] === "P" && e.category === "Blue collar" && rand() < 0.04) ot[d] = 4;
    }
    add("attendance", { company: e.company, employeeId: e.id, month: m, days, ot });
  }
}

add("advances", { company: employees[0].company, employeeId: employees[0].id, date: `${month(-1)}-05`, amount: 6000, monthlyRecovery: 2000, reason: "Medical need" });
add("advances", { company: employees[7].company, employeeId: employees[7].id, date: `${month(-2)}-10`, amount: 3000, monthlyRecovery: 1000, reason: "Festival advance" });
add("fines", { company: employees[2].company, employeeId: employees[2].id, date: `${month(-1)}-12`, amount: 200, reason: "Late reporting" });
add("damages", { company: employees[8].company, employeeId: employees[8].id, date: `${month(-1)}-18`, amount: 500, reason: "Lost torch" });
add("compensation", { company: employees[4].company, employeeId: employees[4].id, date: day(-40), amount: 8000, injury: "Ankle sprain on duty", reason: "Paid towards treatment" });
add("extraPay", { company: employees[1].company, employeeId: employees[1].id, month: month(-1), type: "Arrear", amount: 1500, reason: "Wage revision" });
add("extraPay", { company: employees[3].company, employeeId: employees[3].id, month: month(-1), type: "Bonus", amount: 5000, reason: "Annual bonus" });

[["Haryana", 34, 68], ["Uttar Pradesh", 10, 20], ["Rajasthan", 20, 40], ["Delhi", 1, 2]].forEach(([state, employee, employer]) =>
  add("lwfRates", { state, employee, employer, month: 12 }));
add("companyBanks", { company: SHIELD, bank: "HDFC Bank", account: "50200012345678", ifsc: "HDFC0000123", branch: "Sector 44, Gurugram" });
add("companyBanks", { company: CLEAN, bank: "ICICI Bank", account: "001105009988", ifsc: "ICIC0000011", branch: "Sector 29, Gurugram" });

// ---- Recruitment ----
const candidate = (name: string, designation: string, siteIndex: number, status: string, note = "") => add("candidates", {
  company: sites[siteIndex].company, name, designation, siteId: sites[siteIndex].id, category: "Blue collar", phone: `99590${10000 + records.length}`,
  gender: "Male", dob: "1997-05-14", address: "Sector 56, Gurugram", expectedSalary: 17000, bankName: "State Bank of India", account: "30012345678", ifsc: "SBIN0012345", aadhaar: "XXXX-XXXX-4321", status, note,
});
candidate("Santosh Yadav", "Security Guard", 0, "Pending");
candidate("Mahesh Tanwar", "Security Guard", 4, "Pending");
candidate("Jyothi Kumari", "Housekeeping Staff", 9, "Pending");
candidate("Abdul Rahman", "Gunman", 1, "Sent back", "Gun licence copy missing");
candidate("Prakash Naik", "Security Guard", 1, "Rejected", "Police verification failed");

// ---- Contracts and posting orders ----
customers.forEach((c, i) => {
  const [start, end] = [[-340, 25], [-200, 165], [-380, -15], [-90, 275], [-320, 45], [-100, 265]][i % 6];
  const staff = employees.filter((e) => sites.some((s) => s.id === e.siteId && s.customerId === c.id)).length;
  add("contracts", { company: c.company, customerId: c.id, title: `${c.company === CLEAN ? "Housekeeping" : "Security"} services agreement`, startDate: day(start), endDate: day(end), value: staff * 22000 });
});
add("postingOrders", { company: guard.company, number: num("postingOrders"), employeeId: guard.id, siteId: guard.siteId, shift: "Day (8-8)", fromDate: day(-30), instructions: "Report to the site supervisor at the main gate." });

// ---- Billing ----
const template = add("billTemplates", { name: "Standard GST invoice", heading: "TAX INVOICE", terms: "Payment within the credit period.\nInterest at 18% a year on late payment.", footer: "This is a computer generated invoice." });
const enclosures = ["Attendance sheet", "Wages register", "PF challan copy", "ESIC challan copy"].map((name) => add("enclosures", { name, description: `${name} for the billing month` }));
// Two clients are priced low, so the profitability screen has real loss-makers to show
const rateOf = (ci: number, designation: string) => Math.round(BILL_RATE[designation] * (ci === 4 ? 0.91 : ci === 9 ? 0.80 : 1));
customers.forEach((c, ci) => {
  add("billingSetups", { company: c.company, customerId: c.id, gstType: c.state === "Haryana" ? "CGST + SGST" : "IGST", gstRate: 18, creditDays: 15, templateId: template.id, enclosureIds: enclosures.slice(0, 3).map((e) => e.id), rates: DESIGNATIONS.map((designation) => ({ designation, rate: rateOf(ci, designation) })) });
});
// Bill every client for the month before last, and some of them for last month (the rest stay pending)
let billNo = 0;
const monthEnd = (off: number) => { const [y, mm] = month(off).split("-").map(Number); return `${month(off)}-${pad(new Date(y, mm, 0).getDate())}`; };
// A year of older bills: every client, paid within a few weeks. Rates were revised up 5% seven months ago.
let hist = 0;
for (const offset of [-12, -11, -10, -9, -8, -7, -6, -5]) {
  customers.forEach((c, ci) => {
    const mine = sites.filter((s) => s.customerId === c.id);
    const scale = offset <= -7 ? 0.95 : 1;
    const lines = mine.flatMap((s) => {
      const staff = employees.filter((e) => e.siteId === s.id && e.status === "Active" && String(e.doj) <= monthEnd(offset));
      return Array.from(new Set(staff.map((e) => e.designation as string))).map((designation) => {
        const people = staff.filter((e) => e.designation === designation).length, rate = Math.round(rateOf(ci, designation) * scale);
        return { site: s.name, designation, people, duties: 0, units: people, rate, amount: people * rate };
      });
    });
    if (!lines.length) return;
    const taxable = lines.reduce((a, l) => a + l.amount, 0), tax = Math.round(taxable * 0.18);
    const igst = c.state === "Haryana" ? 0 : tax, cgst = igst ? 0 : Math.round(tax / 2), sgst = igst ? 0 : tax - cgst;
    const bill = add("bills", { company: c.company, number: num("bills"), customerId: c.id, siteIds: mine.map((s) => s.id), month: month(offset), date: `${month(offset + 1)}-02`, dueDate: `${month(offset + 1)}-17`, lines, taxable, cgst, sgst, igst, total: taxable + tax, templateId: template.id, enclosureIds: enclosures.slice(0, 3).map((e) => e.id) });
    add("receipts", { company: c.company, number: num("receipts"), billId: bill.id, date: `${month(offset + 1)}-${pad(10 + ((ci * 5 + hist) % 17))}`, amount: bill.total, mode: "Bank transfer", ref: `UTR${300000 + hist}` });
    hist++;
  });
}
for (const offset of [-4, -3, -2, -1]) {
  customers.forEach((c, ci) => {
    if (offset === -1 && ci > 8) return;
    const slow = (offset === -3 && [2, 4, 9].includes(ci)) || (offset === -4 && ci === 4); // a few clients are slow payers: their older bills stay unpaid
    const mine = sites.filter((s) => s.customerId === c.id);
    const lines = mine.flatMap((s) => {
      const staff = employees.filter((e) => e.siteId === s.id && e.status === "Active" && String(e.doj) <= monthEnd(offset));
      return Array.from(new Set(staff.map((e) => e.designation as string))).map((designation) => {
        const people = staff.filter((e) => e.designation === designation).length;
        return { site: s.name, designation, people, duties: 0, units: people, rate: rateOf(ci, designation), amount: people * rateOf(ci, designation) };
      });
    });
    const taxable = lines.reduce((a, l) => a + l.amount, 0), tax = Math.round(taxable * 0.18);
    const igst = c.state === "Haryana" ? 0 : tax, cgst = igst ? 0 : Math.round(tax / 2), sgst = igst ? 0 : tax - cgst;
    const date = `${month(offset + 1)}-02`;
    const bill = add("bills", { company: c.company, number: num("bills"), customerId: c.id, siteIds: mine.map((s) => s.id), month: month(offset), date, dueDate: `${month(offset + 1)}-17`, lines, taxable, cgst, sgst, igst, total: taxable + tax, templateId: template.id, enclosureIds: enclosures.slice(0, 3).map((e) => e.id) });
    if (offset <= -3 && !slow) add("receipts", { company: c.company, number: num("receipts"), billId: bill.id, date: `${month(offset + 1)}-${pad(10 + ((ci * 5 + billNo) % 17))}`, amount: bill.total, mode: "Bank transfer", ref: `UTR${400000 + billNo}` });
    if (offset === -2 && billNo % 5 !== 2) add("receipts", { company: c.company, number: num("receipts"), billId: bill.id, date: `${month(-1)}-12`, amount: billNo % 6 === 4 ? Math.round(bill.total / 2) : bill.total, mode: "Bank transfer", ref: `UTR${480000 + billNo}` });
    billNo++;
  });
}

// ---- Operations: two days of field duty ----
officers.forEach((o, i) => {
  const route = sites.filter((s) => officerOf.get(s.id) === o).slice(0, 4);
  for (const offset of [-1, 0]) {
    route.forEach((s: any, j: number) => {
      if (offset === 0 && j > 2) return;
      add("duty", { company: o.company, employeeId: o.id, date: day(offset), time: `${pad(8 + j)}:${pad(10 + i * 3 + j * 3)}`, type: j === 0 ? "Start duty" : offset === -1 && j === route.length - 1 ? "End duty" : "Site visit", siteId: s.id, lat: s.lat + (rand() - 0.5) * 0.002, lng: s.lng + (rand() - 0.5) * 0.002, note: j === 1 ? "Checked guard attendance" : "" });
    });
  }
});
const questions = [
  ["Guard check", "Are all guards present and in uniform?", "Yes / No"], ["Guard check", "Is the visitor register up to date?", "Yes / No"],
  ["Safety", "Are fire extinguishers in place and valid?", "Yes / No"], ["Cleanliness", "Rate the cleanliness of the premises", "Rating 1-5"], ["Feedback", "Client feedback", "Text"],
].map(([activity, question, answerType]) => add("questions", { activity, question, answerType }));
sites.forEach((s, i) => add("mappings", { company: s.company, siteId: s.id, questionIds: (i > 4 ? [questions[0], questions[2], questions[3], questions[4]] : [questions[0], questions[1], questions[2], questions[4]]).map((q) => q.id) }));
add("siteReports", { company: sites[0].company, siteId: sites[0].id, by: officers[0].name, date: day(-1), answers: [{ activity: "Guard check", question: questions[0].question, answer: "Yes" }, { activity: "Safety", question: questions[2].question, answer: "No" }, { activity: "Feedback", question: questions[4].question, answer: "Client asked for one more night guard" }] });
add("siteReports", { company: sites[5].company, siteId: sites[5].id, by: officers[2 % officers.length].name, date: day(-3), answers: [{ activity: "Cleanliness", question: questions[3].question, answer: "5" }, { activity: "Guard check", question: questions[0].question, answer: "Yes" }] });

// ---- Sales ----
add("enquiries", { name: "Neha Kapoor", organisation: "Sunrise Apartments", phone: "9700011111", city: "Sector 82, Gurugram", requirement: "4 security guards, day and night", source: "Website", status: "New" });
add("enquiries", { name: "Joseph Mathew", organisation: "Cedar Clinic", phone: "9700022222", city: "Noida Sector 18", requirement: "Housekeeping for 2 floors", source: "Phone", status: "New" });
const lead = (name: string, organisation: string, status: string) => add("leads", { company: SHIELD, name, organisation, phone: `97000${30000 + records.length}`, owner: "Amit Bansal", status, notes: "" });
const leads = [lead("Sanjay Gupta", "Apex Pharma", "Qualified"), lead("Ritu Jain", "Nova Showrooms", "Contacted"), lead("Peter D'Souza", "Harbour Cold Storage", "New")];
[["Apex Pharma - 12 guards", 0, 264000, "Negotiation", 20], ["Nova - 3 showrooms", 1, 132000, "Quotation", 35], ["Harbour - night security", 2, 66000, "Site survey", 50]].forEach(([title, i, value, stage, d]) =>
  add("opportunities", { company: SHIELD, title, leadId: leads[i as number].id, value, stage, closeDate: day(d as number) }));
[[0, 0, "Call", "Confirm the revised rate"], [1, 2, "Visit", "Show sample duty roster"], [2, -1, "WhatsApp", "Share company profile"]].forEach(([i, d, type, note]) =>
  add("followups", { company: SHIELD, leadId: leads[i as number].id, date: day(d as number), type, note, done: false }));

// ---- Inventory ----
const vendor = (name: string, contact: string) => add("vendors", { name, contact, phone: `95000${10000 + records.length}`, gstin: "06AAAFV1234K1Z2", address: "Udyog Vihar, Gurugram" });
const vendors = [vendor("Capital Uniforms", "Salim"), vendor("Sparkle Hygiene Supplies", "Madhavi"), vendor("PowerClean Machines", "Ajay")];
const item = (name: string, category: string, size: string, colour: string, v: number, price: number, reorderLevel: number) => add("items", { name, category, size, colour, vendorId: vendors[v].id, price, reorderLevel });
const items = [
  item("Guard shirt", "Uniform", "M", "Sky blue", 0, 420, 20), item("Guard shirt", "Uniform", "L", "Sky blue", 0, 420, 20), item("Guard trousers", "Uniform", "32", "Navy", 0, 550, 20),
  item("Safety shoes", "Uniform", "9", "Black", 0, 900, 10), item("Floor cleaner 5L", "Cleaning material", "5 L", "", 1, 380, 15), item("Mop set", "Cleaning material", "", "Red", 1, 260, 10),
  item("Single disc scrubber", "Machinery & equipment", "17 in", "", 2, 38000, 1), item("Wet & dry vacuum", "Machinery & equipment", "30 L", "", 2, 14500, 2),
];
const po = (v: number, offset: number, lines: [number, number][]) => add("purchaseOrders", { number: num("purchaseOrders"), vendorId: vendors[v].id, date: day(offset), branch: BRANCHES[0], lines: lines.map(([i, qty]) => ({ itemId: items[i].id, qty, price: items[i].price })) });
const received = [po(0, -45, [[0, 60], [1, 50], [2, 80], [3, 25]]), po(1, -30, [[4, 40], [5, 24]]), po(2, -25, [[6, 2], [7, 4]])];
received.forEach((p) => p.lines.forEach((l: any) => add("movements", { type: "inward", itemId: l.itemId, qty: l.qty, branch: p.branch, poId: p.id, vendorId: p.vendorId, date: p.date })));
po(0, -3, [[0, 40], [1, 40]]);
const move = (type: string, i: number, qty: number, toType: string, toName: string) => add("movements", { type, itemId: items[i].id, qty, branch: BRANCHES[0], toType, toName, date: day(-10) });
move("issue", 0, 45, "Site", "Orbit Tower A"); move("issue", 1, 20, "Branch", "Noida"); move("issue", 4, 30, "Site", "Bluebell Campus");
move("issue", 2, 12, "Field Officer", `${officers[0].name} (${officers[0].code})`); move("issue", 3, 2, "Employee", `${guard.name} (${guard.code})`);
move("issue", 7, 1, "Site", "Zenith Mall Sector 29"); move("return", 3, 1, "Employee", `${guard.name} (${guard.code})`);

// ---- Tasks across the hierarchy ----
const at18 = (offset: number) => `${day(offset)}T18:00`;
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000);
const task = (from: any, to: any, title: string, status: string, due: number, priority = "Medium", extra: Record<string, any> = {}) => add("tasks", {
  title, description: "", assigneeId: to.id, assignedBy: from.id, priority, due: at18(due), status, acceptedAt: ago(48).toISOString(), comments: [],
  ...(status === "Done" ? { doneAt: ago(24).toISOString() } : {}), ...extra,
});
const WAIT = { acceptedAt: null };
task(ceo, md, "Share the quarterly profit and cash plan", "To Do", 5, "High");
task(md, md, "Review the monthly MIS with the accounts team", "To Do", 2, "High");
task(md, md, "Meet Orbit Tech Park leadership on renewal", "In Progress", 4, "Critical");
task(ad, md, "Approve the revised manpower budget", "To Do", 1, "High", WAIT);
const said = (by: string, hours: number, text: string) => ({ comments: [{ by, at: ago(hours).toISOString(), text }] });
task(md, ad, "Prepare quarterly business review for the board", "In Progress", 6, "High");
task(md, ad, "Plan manpower for the two new Noida contracts", "To Do", 3, "Critical", WAIT);
task(md, hrHead, "Publish the revised leave policy", "Review", 2);
task(md, accHead, "Cash flow forecast for the next quarter", "To Do", 8, "High");
task(ad, bm, "Cover the night-shift shortfall at Orbit Tech Park", "In Progress", 1, "Critical", said("Sanjay Yadav", 5, "Two relievers arranged, one more needed."));
task(ad, bm, "Submit the monthly branch operations report", "To Do", -2, "High");
task(ad, bmBhiwadi, "Renew gun licence records for Vertex Pharma", "Blocked", -1, "High", said("Mahender Chauhan", 20, "Waiting for the licence office."));
task(ad, crmHead, "Close the open complaints from Lotus Hospitals", "In Progress", 0, "High");
task(ad, accHead, "Follow up on overdue client payments", "In Progress", 4, "High");
task(ad, hrHead, "Police verification drive for pending staff", "To Do", 12);
task(ad, gem, "File the GeM bid for the district hospital tender", "In Progress", 2, "Critical");
task(ad, marketing, "Website enquiry campaign for Bhiwadi industries", "To Do", 9, "Medium", WAIT);
task(ad, bdExec, "Meet five new prospects in Noida Sector 62", "In Progress", 5);
task(bm, officers[0], "Night patrol check at all Orbit towers", "To Do", 1, "High", WAIT);
task(bm, officers[0], "Collect signed attendance sheets from your sites", "In Progress", 3);
task(bm, officers[1], "Investigate the visitor register complaint", "Review", -1);
task(bm, officers[2], "Replace worn uniforms at Meridian blocks", "To Do", 7);
task(bm, officers[3], "Fire drill at Nova Data Centre", "Done", -3, "High");
task(bm, officers[4], "Guard briefing at Sunrise Apartments", "To Do", -2);
task(bmBhiwadi, officers[5], "Check CCTV coverage at Vertex Plant 1", "In Progress", 2);
task(bmBhiwadi, officers[6], "Arrange reliever for Metro Yard", "Blocked", 0, "High");
task(officers[0], supervisor, "Verify every guard has a valid ID card", "In Progress", 4);
task(officers[0], supervisor, "Update the duty roster for next week", "To Do", 2, "Medium", WAIT);
task(supervisor, guard, "Check all fire extinguishers on floors 1 to 6", "To Do", 0, "High", WAIT);
task(supervisor, guard, "Keep the visitor register up to date", "In Progress", 5);
task(hrHead, hrExec, "Issue ID cards to this month's new joiners", "In Progress", 3);
task(hrHead, drivers[0], "Vehicle service for QRT van 1", "To Do", 6);
task(accHead, accExec, "Reconcile bank receipts for last month", "To Do", -1, "High");
task(crmHead, hrHead, "Guard replacement requested by Zenith Mall", "To Do", 1, "High", WAIT);
task(bdExec, telecaller, "Call back last week's enquiries", "Done", -1);
officers.forEach((o, i) => sites.filter((s) => officerOf.get(s.id) === o).forEach((s, j) => {
  task(i < 5 ? bm : bmBhiwadi, o, `Weekly site visit: ${s.name}`, ["Done", "Done", "In Progress", "To Do"][(i + j) % 4], ((i + j) % 7) - 1);
}));
for (const [from, to, title, every, weekday, monthDay] of [
  [bm, officers[0], "Send the daily deployment status", "Every day", 1, 1], [ad, bm, "Weekly review of branch complaints", "Every week", 1, 1],
  [hrHead, hrExec, "Run payroll attendance check", "Every month", 1, 25], [officers[0], supervisor, "Morning roll call and report", "Every day", 1, 1],
] as const) add("taskRepeats", { title, assigneeId: to.id, createdBy: from.id, priority: "Medium", every, weekday, monthDay, time: "18:00" });

// ---- Three months of task history, so the performance dashboard has something real to rank and trend ----
// Each person gets a steady habit (how reliable they are) and a direction (improving or slipping), so scores differ and trends point both ways.
{
  const TITLES: Record<string, string[]> = {
    Operations: ["Site visit and report", "Check guard attendance and turnout", "Collect signed muster sheets", "Resolve a client complaint at the site", "Night patrol audit", "Uniform and kit inspection", "Arrange a reliever for an absent guard", "Review incident register"],
    "CRM & Support": ["Close open client complaints", "Call back clients with pending issues", "Prepare the weekly client service report", "Update client contact records"],
    "Business Development": ["Meet new prospects", "Send quotations to enquiries", "Follow up on pending proposals", "Update the sales pipeline"],
    "Digital Marketing": ["Publish this week's social posts", "Run the enquiry campaign report", "Update the website content", "Collect client testimonials"],
    "GeM & Tenders": ["Prepare a tender document", "Submit a bid on the portal", "Track tender results", "Renew tender registrations"],
    "HR & Admin": ["Complete police verification files", "Issue ID cards to new joiners", "Update the joining and exit records", "Review leave and attendance corrections"],
    "Accounts & Finance": ["Reconcile bank receipts", "Raise and send client bills", "Follow up overdue payments", "Prepare the compliance filings"],
    "Associate Director": ["Review branch performance", "Approve the manpower plan", "Client escalation meeting"],
  };
  const everyone = [bm, bmBhiwadi, crmHead, hrHead, accHead, bdExec, marketing, gem, hrExec, accExec, telecaller, ...officers, ...supervisors.slice(0, 12)];
  const quad = (diligence: number) => { const r = rand(); return r < 0.22 ? 1 : r < 0.22 + 0.2 + diligence * 0.25 ? 2 : r < 0.9 ? 3 : 4; };
  const stamp = (offsetDays: number, hour = 18) => { const d = new Date(now); d.setDate(d.getDate() + offsetDays); d.setHours(hour, 0, 0, 0); return d; };
  everyone.forEach((p, idx) => {
    const boss = employees.find((e) => e.id === p.reportsTo) ?? ad;
    const diligence = 0.45 + rand() * 0.5, direction = (rand() - 0.45) * 0.5;
    const titles = TITLES[p.division] ?? TITLES.Operations;
    const count = 50 + Math.floor(rand() * 26);
    for (let k = 0; k < count; k++) {
      const age = Math.floor(rand() * 88) + 1; // days ago the work was due
      const recency = 1 - age / 90;
      const chance = Math.min(0.98, Math.max(0.2, diligence + direction * (recency - 0.5)));
      // Old work is almost always closed by now, some of it late; only recent work is still open
      const done = rand() < (age > 21 ? chance + (1 - chance) * 0.8 : chance);
      const kind = rand() < 0.35 ? "Scheduled" : "Ad-hoc";
      const due = stamp(-age);
      const assigned = stamp(-age - 1 - Math.floor(rand() * 5), 10);
      const finished = done ? new Date(due.getTime() + (rand() < diligence ? -rand() * 40 : 20 + rand() * 90) * 3_600_000) : null;
      const rework = done && rand() < (1 - diligence) * 0.55 ? 1 + (rand() < 0.25 ? 1 : 0) : 0;
      const verified = done && finished! < new Date(now.getTime() - 86_400_000) && rand() < 0.82;
      const quality = Math.max(1, Math.min(5, Math.round(1.6 + diligence * 3.3 + (rand() - 0.5) * 1.6 - rework * 0.6)));
      const open = done ? null : rand() < 0.2 ? "Blocked" : rand() < 0.5 ? "In Progress" : "To Do";
      add("tasks", {
        title: `${titles[(idx + k) % titles.length]}${kind === "Scheduled" ? "" : ` (${["Zenith Mall", "Orbit Tech Park", "Lotus Hospitals", "Vertex Pharma", "Meridian"][k % 5]})`}`,
        description: "", assigneeId: p.id, assignedBy: boss.id, priority: rand() < 0.2 ? "High" : "Medium", due: `${iso(due)}T18:00`, assignedAt: assigned.toISOString(),
        acceptedAt: new Date(assigned.getTime() + 3_600_000 * (1 + rand() * 20)).toISOString(), status: done ? "Done" : open, kind, quadrant: quad(diligence), hours: 1 + Math.floor(rand() * 6),
        ...(done ? { doneAt: finished!.toISOString(), rework, verified, ...(verified ? { quality, verifiedBy: boss.id } : {}) } : {}),
        comments: rand() < 0.3 + diligence * 0.55 ? [{ by: p.name, at: new Date(assigned.getTime() + 8 * 3_600_000).toISOString(), text: done ? "On it, will update when finished." : "Started. Waiting for one input." }] : [],
        ...(open === "Blocked" ? { comments: [{ by: p.name, at: due.toISOString(), text: "Waiting for the client to confirm." }] } : {}),
      }, assigned);
    }
  });
}

// ---- Request types: who approves, in what order, within how many hours ----
const step = (to: string, label: string, slaHours: number) => ({ to, label, slaHours });
const type = (name: string, kind: string, help: string, steps: ReturnType<typeof step>[]) => add("requestTypes", { name, kind, help, steps });
const T = {
  leave: type("Leave", "Leave", "Earned, sick or casual leave.", [step("Reporting manager", "Manager approval", 24), step("HR & Admin", "HR confirmation", 24)]),
  ot: type("Overtime", "Overtime", "Claim extra hours worked.", [step("Reporting manager", "Manager approval", 48)]),
  id: type("ID card", "ID card", "New or replacement identity card.", [step("HR & Admin", "HR prints the card", 24)]),
  dress: type("Security dress / uniform", "Security dress / uniform", "New or replacement uniform, shoes or gear.", [step("Reporting manager", "Manager approval", 24), step("HR & Admin", "Stores issue the items", 72)]),
  access: type("System access", "System access", "Login or access to a system or site.", [step("Reporting manager", "Manager approval", 24), step("HR & Admin", "Access created", 48)]),
  salary: type("Salary query", "Salary query", "A question about your salary or deductions.", [step("Accounts & Finance", "Accounts reply", 48)]),
  grievance: type("Grievance", "Grievance", "Raise a concern confidentially with HR.", [step("HR & Admin", "HR review", 48)]),
};

// ---- Sample requests ----
const people = employees.map((e) => ({ id: e.id, name: e.name, division: e.division, reportsTo: e.reportsTo, status: e.status })) as unknown as Person[];
const attendanceRec = new Map(records.filter((r) => r.collection === "attendance").map((r) => [`${r.data.employeeId}|${r.data.month}`, r.data]));
/** done = steps already approved; hours = how long ago it was raised; "rejected" rejects at the current step. */
function request(who: any, t: any, reason: string, hours: number, done = 0, extra: Record<string, any> = {}, rejected = "") {
  const steps: any[] = t.steps.map((x: any) => ({ ...x, approverId: approverFor({ people }, who, x.to)!.id, startedAt: null as string | null }));
  const gap = hours / (done + 1);
  const current = Math.min(done, steps.length - 1);
  for (let i = 0; i <= current; i++) {
    steps[i].startedAt = ago(hours - gap * i).toISOString();
    if (i < done || rejected) Object.assign(steps[i], { decidedAt: ago(hours - gap * (i + 0.7)).toISOString(), decidedBy: steps[i].approverId, decision: i < done ? "Approved" : "Rejected", note: i < done ? "" : rejected });
  }
  const status = rejected ? "Rejected" : done >= steps.length ? "Approved" : "Pending";
  const data: Record<string, any> = { typeId: t.id, typeName: t.name, kind: t.kind, personId: who.id, company: who.company, reason, detail: "", attachment: "", number: `REQ-${String((counters.requests = (counters.requests ?? 0) + 1)).padStart(4, "0")}`, steps, current, status, ...extra };
  if (status !== "Pending") data.closedAt = steps[current].decidedAt;
  if (data.from) {
    data.to ??= data.from;
    let n = 0;
    for (let d = new Date(`${data.from}T00:00:00`); d <= new Date(`${data.to}T00:00:00`); d.setDate(d.getDate() + 1)) {
      if (d.getDay() === 0) continue;
      n++;
      const rec = status === "Approved" && t.kind === "Leave" ? attendanceRec.get(`${who.id}|${iso(d).slice(0, 7)}`) : undefined;
      if (rec && rec.days[d.getDate()]) rec.days[d.getDate()] = "L";
    }
    data.days = n;
  }
  add("requests", data, ago(hours));
}
/** Never starts on a Sunday, so every leave has at least one working day. */
const leaveOf = (leaveType: keyof typeof LEAVE_TYPES, offset: number, length = 1) => {
  const start = new Date(`${day(offset)}T00:00:00`).getDay() === 0 ? offset + 1 : offset;
  return { leaveType, from: day(start), to: day(start + length - 1) };
};
const siteGuards = (i: number) => employees.filter((e) => e.siteId === sites[i].id && e.designation === "Security Guard");
// The demo guard: history, one waiting, one stuck past its time
request(guard, T.leave, "Family function at home town", 900, 2, leaveOf("Earned leave", -34, 3));
request(guard, T.leave, "Fever", 600, 2, leaveOf("Sick leave", -22, 1));
request(guard, T.leave, "Personal work at the bank", 5, 0, leaveOf("Casual leave", 4, 1));
request(guard, T.dress, "Shoes are worn out", 80, 0, { detail: "Safety shoes, size 9" });
request(guard, T.ot, "Stayed back as reliever did not arrive", 500, 1, { from: day(-20), detail: "4 hours" });
// Others at the same site, some stuck so the escalation chain is visible
const other = siteGuards(0);
request(other[1], T.id, "Lost my ID card", 30, 0);
request(other[2], T.leave, "Sister's wedding", 40, 1, leaveOf("Earned leave", 8, 4));
request(other[3], T.salary, "Overtime of last month is missing in salary", 130, 0);
request(other[4], T.grievance, "Weekly off has been skipped twice", 20, 0);
request(other[5], T.leave, "Medical appointment", 60, 0, leaveOf("Sick leave", 1, 1));
// Office and field staff
request(officers[0], T.leave, "Child's school event", 6, 0, leaveOf("Casual leave", 6, 1));
request(officers[1], T.access, "Need login for the new client portal", 100, 1, { detail: "Meridian visitor system" });
request(supervisor, T.dress, "Raincoats for the gate staff", 30, 1, { detail: "Raincoats x 6" });
request(marketing, T.leave, "Travel", 200, 2, leaveOf("Earned leave", 10, 2));
request(accExec, T.leave, "Personal work", 300, 0, leaveOf("Casual leave", -9, 1), "Month-end closing; please choose another date.");
request(bdExec, T.ot, "Weekend client visit", 90, 1, { from: day(-4), detail: "6 hours" });
request(bm, T.leave, "Family trip", 26, 0, leaveOf("Earned leave", 15, 3));
// Volume from across the branches
for (let i = 1; i < sites.length; i++) {
  const who = siteGuards(i)[i % 3] ?? employees.find((e) => e.siteId === sites[i].id && e.designation === "Housekeeping Staff");
  if (!who) continue;
  const t = [T.leave, T.dress, T.id, T.leave, T.salary, T.ot][i % 6];
  const extra = t === T.leave ? leaveOf((["Earned leave", "Sick leave", "Casual leave"] as const)[i % 3], 2 + (i % 9), 1 + (i % 2)) : t === T.ot ? { from: day(-3), detail: "4 hours" } : t === T.dress ? { detail: "Guard shirt and trousers" } : {};
  const reason = t === T.leave ? "Personal work" : t === T.id ? "Card damaged" : t === T.salary ? "Deduction not clear" : t === T.ot ? "Extra shift" : "Uniform torn";
  request(who, t, reason, 2 + ((i * 7) % 32), i % 5 === 0 ? t.steps.length : 0, extra);
}

// ---- Learning: videos, reading material, quizzes and who has finished ----
const quiz = (q: string, a: string, b: string, c: string, answer: string) => ({ q, a, b, c, answer });
const course = (title: string, category: string, mandatory: boolean, audience: string, dueDays: number, startedDaysAgo: number, videoUrl: string, reading: string, questions: ReturnType<typeof quiz>[]) =>
  add("courses", { title, category, mandatory, audience, dueDays, passPct: 60, videoUrl, reading, document: "", quiz: questions }, ago(startedDaysAgo * 24));
const fire = course("Fire safety basics", "Safety", true, "Everyone", 15, 25, "/training/fire.mp4",
  "Raise the alarm first, then call the fire brigade on 101.\nUse an extinguisher only on a small fire and only with a clear exit behind you.\nPASS: Pull the pin, Aim at the base, Squeeze the handle, Sweep side to side.\nNever use a lift during a fire.", [
  quiz("What do you do first when you see a fire?", "Take a video", "Raise the alarm", "Go home", "B"),
  quiz("Where do you aim the extinguisher?", "At the base of the fire", "At the top of the flames", "At the ceiling", "A"),
  quiz("Can you use the lift during a fire?", "Yes, if it works", "Only for one floor", "No, never", "C"),
]);
const conduct = course("Guard conduct and duties", "Conduct", true, "Operations", 30, 12, "/training/guard.mp4",
  "Report 15 minutes before your shift in full uniform with your ID card.\nRecord every visitor in the register.\nNever leave your post without a reliever.\nReport anything unusual to your supervisor at once.", [
  quiz("When should you report for duty?", "Exactly on time", "15 minutes before the shift", "Any time", "B"),
  quiz("Your reliever has not come. What do you do?", "Stay and inform the supervisor", "Leave on time", "Ask a visitor to watch", "A"),
  quiz("Who is written in the visitor register?", "Only strangers", "Only vendors", "Every visitor", "C"),
]);
const posh = course("Prevention of sexual harassment (POSH)", "Compliance", true, "Everyone", 45, 10, "/training/posh.mp4",
  "Every employee has the right to a safe workplace.\nComplaints go to the Internal Committee and are kept confidential.\nA complaint can be made within three months of the incident.", [
  quiz("Who does a complaint go to?", "The Internal Committee", "A friend", "The client", "A"),
  quiz("Complaints are handled", "In public", "Confidentially", "On social media", "B"),
]);
course("Customer service for site staff", "Skills", false, "Everyone", 60, 8, "", "Greet politely, listen fully, and pass complaints to the supervisor the same day.", [
  quiz("A visitor is upset. What do you do first?", "Argue", "Listen calmly", "Walk away", "B"),
]);
employees.filter((e) => e.status === "Active" && e !== guard && e !== supervisor).forEach((e, i) => {
  ([[fire, 82], [conduct, 55], [posh, 40]] as const).forEach(([c, percent], j) => {
    if (c === conduct && e.division !== "Operations") return;
    if ((i * 37 + j * 11) % 100 < percent) add("progress", { personId: e.id, courseId: c.id, video: true, doc: true, score: i % 4 ? 100 : 67, attempts: 1, passedAt: ago(24 + (i % 200)).toISOString() });
  });
});

// ---- Minimum wages (sample values: check the current notification for each state) and one closed month ----
for (const w of SAMPLE_MIN_WAGES) add("minWages", { state: w.state, skill: w.skill, monthly: w.monthly });
add("monthLocks", { month: day(-70).slice(0, 7), lockedBy: "Demo setup", lockedAt: new Date().toISOString(), netPay: 0, people: 0 });

// ---- Save ----
await sql.begin(async (tx) => {
  await tx`truncate erp_records, erp_users, erp_counters`;
  for (let i = 0; i < records.length; i += 500) {
    await tx`insert into erp_records ${tx(records.slice(i, i + 500).map((r) => ({ ...r, data: tx.json(r.data) })) as any)}`;
  }
  for (const [name, value] of Object.entries(counters)) await tx`insert into erp_counters (name, value) values (${name}, ${value})`;
  const keys = (pattern: RegExp) => BUSINESS_SCREEN_KEYS.filter((k) => pattern.test(k));
  const hash = hashPassword(DEMO_PASSWORD);
  const user = (user_id: string, person: any, access: string[], is_admin = false, companies: readonly string[] = COMPANIES) =>
    tx`insert into erp_users (user_id, name, password_hash, is_admin, access, companies, employee_id) values (${user_id}, ${person.name}, ${hash}, ${is_admin}, ${tx.json(access)}, ${tx.json([...companies])}, ${person.id})`;
  await user("ceo", ceo, [], true);
  await user("admin", md, [], true);
  await user("ad", ad, keys(/^(?!control\.)/));
  await user("bm", bm, keys(/^(operations\.|recruitment\.|payroll\.attendance|compliance\.expiry)/));
  await user("bmbhiwadi", bmBhiwadi, keys(/^(operations\.|recruitment\.|payroll\.attendance)/));
  await user("field", officers[0], ["recruitment.mobile", "operations.markDuty", "operations.dutyReports", "operations.officerMuster", "operations.siteReports"], false, [SHIELD]);
  await user("supervisor", supervisor, []);
  await user("guard", guard, []);
  await user("hr", hrHead, keys(/^(recruitment|payroll|compliance)\./));
  await user("accounts", accHead, keys(/^(billing\.|compliance\.|payroll\.(salary|reports|bankFile|settlement|monthClose|wageCheck))/));
  await user("crm", crmHead, keys(/^(customers\.|operations\.siteReports)/));
  await user("bd", bdExec, keys(/^sales\./));
  await user("marketing", marketing, keys(/^sales\./));
  await user("gem", gem, keys(/^(sales\.|customers\.contracts)/));
});
console.log(`Demo ready: ${records.length} sample records, ${employees.length} employees. Password for every login: ${DEMO_PASSWORD}`);
await sql.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
