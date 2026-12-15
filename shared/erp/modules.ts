// One description of every module and screen. The menu, the tables, the forms, the access rights
// and the server's permission checks are all generated from this file.

import { APPROVER_OPTIONS, DIVISIONS, REQUEST_KINDS } from "./org";
import { SKILLS } from "./extras";

export type FieldType = "text" | "number" | "date" | "time" | "select" | "textarea" | "file" | "photo" | "ref" | "multiref" | "checkbox" | "lines";

export type Field = {
  key: string;
  label: string;
  type?: FieldType; // default: text
  options?: readonly string[];
  ref?: string; // collection, for ref / multiref
  required?: boolean;
  default?: unknown;
  hint?: string;
  table?: boolean; // show as a column
  section?: string; // groups fields into tabs on long forms
  lines?: Field[]; // sub-fields of a "lines" field
};

export type Screen = {
  key: string;
  label: string;
  help: string; // one plain sentence shown under the title
  features: number[];
  view?: string; // custom screen; without it the generic table + form is used
  collection?: string;
  reads?: string[];
  writes?: string[];
  fields?: Field[];
  addLabel?: string;
  who?: "manager" | "hr" | "admin"; // self-service screens only; default is everyone
};

/** "self" modules are for every employee; the rest are granted in the Control Panel. */
export type Module = { key: string; label: string; icon: string; screens: Screen[]; self?: boolean };

export const DESIGNATIONS = ["Security Guard", "Head Guard", "Gunman", "Supervisor", "Field Officer", "Housekeeping Staff", "QRT Driver", "Office Executive", "Telecaller", "Manager", "Branch Manager", "Associate Director", "Managing Director", "Chief Executive Officer"] as const;
export const BRANCHES = ["Gurugram", "Noida", "Bhiwadi"] as const;
export const COMPANIES = ["Shield Security Services", "CleanPro Facility Services"] as const;
export const CATEGORIES = ["Blue collar", "White collar"] as const;
export const ITEM_CATEGORIES = ["Uniform", "Cleaning material", "Machinery & equipment"] as const;
export const STATES = ["Haryana", "Uttar Pradesh", "Rajasthan", "Delhi"] as const;
export const SHIFTS = ["General (9-6)", "Day (8-8)", "Night (8-8)"] as const;

const company: Field = { key: "company", label: "Company", type: "select", options: COMPANIES, required: true, default: COMPANIES[0] };
const customerRef: Field = { key: "customerId", label: "Client", type: "ref", ref: "customers", required: true, table: true };
const siteRef: Field = { key: "siteId", label: "Site / Unit", type: "ref", ref: "sites", required: true, table: true };
const employeeRef: Field = { key: "employeeId", label: "Employee", type: "ref", ref: "employees", required: true, table: true };

const customerFields: Field[] = [
  company,
  { key: "name", label: "Client name", required: true, table: true },
  { key: "contact", label: "Contact person", table: true },
  { key: "phone", label: "Phone", table: true },
  { key: "email", label: "Email" },
  { key: "gstin", label: "GSTIN", table: true },
  { key: "address", label: "Address", type: "textarea" },
  { key: "state", label: "State", type: "select", options: STATES, default: "Haryana", table: true },
  { key: "pin", label: "PIN code", hint: "Needed on e-invoices" },
  { key: "openingBalance", label: "Opening balance from last year (₹)", type: "number", default: 0 },
];

const siteFields: Field[] = [
  customerRef,
  { key: "name", label: "Site / Unit name", required: true, table: true },
  { key: "city", label: "City / Location", table: true },
  { key: "state", label: "State", type: "select", options: STATES, default: "Haryana" },
  { key: "address", label: "Address", type: "textarea" },
  { key: "branch", label: "Branch", type: "select", options: BRANCHES, default: BRANCHES[0], table: true },
  { key: "zone", label: "Zone", type: "select", options: ["North", "South", "East", "West", "Central"], default: "Central" },
  { key: "group", label: "PF challan group", hint: "Sites with the same group can get their own PF challan", default: "Group A" },
  { key: "pfCode", label: "PF code", default: "GNGGN0012345" },
  { key: "esicCode", label: "ESIC code", default: "69000123450000999", table: true },
  { key: "invoiceBatch", label: "Invoice option", type: "select", options: ["Separate bill for this site", "Combined with other sites of the client"], default: "Separate bill for this site" },
  { key: "lat", label: "Latitude (for map)", type: "number" },
  { key: "lng", label: "Longitude (for map)", type: "number" },
  { key: "radius", label: "Attendance radius (metres)", type: "number", default: 200, hint: "People who check in within this distance of the map pin count as present at the site" },
];

const person: Field[] = [
  { key: "name", label: "Full name", required: true, table: true, section: "Personal" },
  { key: "photo", label: "Photograph", type: "photo", section: "Personal" },
  { ...company, section: "Personal" },
  { key: "category", label: "Collar type", type: "select", options: CATEGORIES, default: CATEGORIES[0], table: true, section: "Personal" },
  { key: "designation", label: "Designation", type: "select", options: DESIGNATIONS, default: DESIGNATIONS[0], table: true, section: "Personal" },
  { ...siteRef, required: false, section: "Personal" },
  { key: "phone", label: "Phone", required: true, table: true, section: "Personal" },
  { key: "email", label: "Email", hint: "Optional: salary and approval messages are also sent here", section: "Personal" },
  { key: "dob", label: "Date of birth", type: "date", section: "Personal" },
  { key: "gender", label: "Gender", type: "select", options: ["Male", "Female", "Other"], default: "Male", section: "Personal" },
  { key: "address", label: "Address", type: "textarea", section: "Personal" },
];

const bankKyc: Field[] = [
  { key: "bankName", label: "Bank name", section: "Bank & KYC" },
  { key: "account", label: "Account number", section: "Bank & KYC" },
  { key: "ifsc", label: "IFSC", section: "Bank & KYC" },
  { key: "aadhaar", label: "Aadhaar number", section: "Bank & KYC" },
  { key: "pan", label: "PAN", section: "Bank & KYC" },
  { key: "uan", label: "PF UAN", section: "Bank & KYC" },
  { key: "esicNo", label: "ESIC IP number", section: "Bank & KYC" },
];

export const EMPLOYEE_FIELDS: Field[] = [
  ...person,
  ...bankKyc,
  { key: "doj", label: "Date of joining", type: "date", section: "HR", table: true },
  { key: "division", label: "Division", type: "select", options: DIVISIONS, default: "Operations", section: "HR", table: true },
  { key: "branch", label: "Branch", type: "select", options: BRANCHES, default: BRANCHES[0], section: "HR", table: true },
  { key: "reportsTo", label: "Reports to", type: "ref", ref: "employees", section: "HR" },
  { key: "status", label: "Status", type: "select", options: ["Active", "Left"], default: "Active", table: true, section: "HR" },
  { key: "dol", label: "Date of leaving", type: "date", section: "HR" },
  { key: "leftReason", label: "Reason for leaving", section: "HR" },
  { key: "qualification", label: "Highest qualification", section: "Education" },
  { key: "qualificationDoc", label: "Certificate", type: "file", section: "Education" },
  { key: "experience", label: "Previous experience", type: "textarea", section: "Experience" },
  { key: "experienceDoc", label: "Experience letter", type: "file", section: "Experience" },
  { key: "policeStatus", label: "Police verification", type: "select", options: ["Pending", "Submitted", "Verified"], default: "Pending", section: "Police" },
  { key: "policeRef", label: "Police station / reference", section: "Police" },
  { key: "policeValidTill", label: "Police verification valid till", type: "date", section: "Police" },
  { key: "policeDoc", label: "Verification document", type: "file", section: "Police" },
  { key: "licenceValidTill", label: "Security / arms licence valid till", type: "date", section: "Police", hint: "For guards and gunmen; used for expiry alerts" },
  { key: "family", label: "Family members", type: "lines", section: "Family", lines: [
    { key: "name", label: "Name" }, { key: "relation", label: "Relation" }, { key: "dob", label: "Date of birth", type: "date" },
  ] },
  { key: "idProofs", label: "ID proofs", type: "lines", section: "ID proofs", lines: [
    { key: "type", label: "Type", type: "select", options: ["Aadhaar", "PAN", "Voter ID", "Driving licence", "Passport", "Gun licence"] },
    { key: "number", label: "Number" }, { key: "file", label: "Document", type: "file" },
  ] },
];

export const CANDIDATE_FIELDS: Field[] = [
  ...person,
  { key: "expectedSalary", label: "Expected salary (₹ / month)", type: "number", section: "Personal" },
  ...bankKyc.slice(0, 5),
  { key: "aadhaarDoc", label: "Aadhaar copy", type: "file", section: "Documents" },
  { key: "resumeDoc", label: "Resume / application", type: "file", section: "Documents" },
  { key: "certificateDoc", label: "Education certificate", type: "file", section: "Documents" },
];

const money = (key: string, label: string, def = 0): Field => ({ key, label, type: "number", default: def, table: true });

const chargeScreen = (key: string, label: string, help: string, feature: number, extra: Field[] = []): Screen => ({
  key, label, help, features: [feature], collection: key, reads: ["employees"], addLabel: `Add entry`,
  fields: [employeeRef, { key: "date", label: "Date", type: "date", required: true, table: true }, money("amount", "Amount (₹)"), ...extra, { key: "reason", label: "Reason", table: true }],
});

export const MODULES: Module[] = [
  {
    key: "tasks", label: "Tasks", icon: "ListTodo", self: true, screens: [
      { key: "board", label: "Task Board", help: "Your own work, work sent to you, and work you gave to others.", features: [], view: "taskBoard" },
      { key: "team", label: "Team Overview", help: "How everyone below you is doing: open, late and waiting.", features: [], view: "taskTeam", who: "manager" },
      { key: "performance", label: "Performance Dashboard", help: "Who is productive: scores, ranking by role, late work, quality and what each manager should do next.", features: [], view: "performance", who: "manager" },
      { key: "org", label: "Organisation", help: "Who reports to whom, with the open work against each name.", features: [], view: "orgChart" },
      { key: "repeat", label: "Repeating Tasks", help: "Set up once; the task appears on the right day by itself.", features: [], view: "taskRepeat", who: "manager" },
    ],
  },
  {
    key: "services", label: "Employee Services", icon: "LifeBuoy", self: true, screens: [
      { key: "requests", label: "My Requests", help: "Raise leave, ID card, uniform or access requests and see exactly where each one is.", features: [], view: "myRequests" },
      { key: "approvals", label: "Approvals", help: "Requests waiting for your decision, including ones escalated to you.", features: [], view: "requestApprovals", who: "manager" },
      { key: "attendance", label: "My Attendance", help: "Check in and out at your site. Your location is checked against the site.", features: [], view: "myAttendance" },
      { key: "leave", label: "Leave Balance", help: "Earned, sick and casual leave: what you have and what you have used.", features: [], view: "leaveBalance" },
      { key: "documents", label: "My Pay & Documents", help: "Your salary slips, ID card and letters.", features: [], view: "myDocuments" },
      { key: "sla", label: "SLA Dashboard", help: "What is on time, what is late and who it has been escalated to.", features: [], view: "slaBoard", who: "manager" },
      { key: "rules", label: "Routing & SLA Rules", help: "For each request: who approves, in what order, and within how many hours.", features: [], collection: "requestTypes", who: "admin", addLabel: "New request type", fields: [
        { key: "name", label: "Request name", required: true, table: true },
        { key: "kind", label: "Form used", type: "select", options: REQUEST_KINDS, required: true, table: true },
        { key: "help", label: "Short description", table: true },
        { key: "steps", label: "Approval steps, in order", type: "lines", required: true, lines: [
          { key: "to", label: "Goes to", type: "select", options: APPROVER_OPTIONS }, { key: "label", label: "Step name" }, { key: "slaHours", label: "SLA (hours)", type: "number" },
        ] },
      ] },
    ],
  },
  {
    key: "learning", label: "Learning", icon: "GraduationCap", self: true, screens: [
      { key: "mine", label: "My Learning", help: "Watch, read and pass the quiz. Mandatory courses have a due date.", features: [], view: "myLearning" },
      { key: "report", label: "Completion Report", help: "Who has finished their mandatory training and who is late.", features: [], view: "learningReport", who: "manager" },
      { key: "courses", label: "Manage Courses", help: "Add videos, documents and quiz questions.", features: [], collection: "courses", who: "hr", addLabel: "New course", fields: [
        { key: "title", label: "Course title", required: true, table: true },
        { key: "category", label: "Category", type: "select", options: ["Safety", "Conduct", "Compliance", "Skills", "Onboarding"], default: "Safety", table: true },
        { key: "mandatory", label: "Mandatory", type: "checkbox", default: true, table: true },
        { key: "audience", label: "Who must take it", type: "select", options: ["Everyone", ...DIVISIONS], default: "Everyone", table: true },
        { key: "dueDays", label: "Days to complete", type: "number", default: 15, table: true },
        { key: "passPct", label: "Pass mark %", type: "number", default: 60 },
        { key: "videoUrl", label: "Video link", hint: "A link to an .mp4 file or a YouTube video" },
        { key: "reading", label: "Reading material", type: "textarea" },
        { key: "document", label: "Attached document", type: "file" },
        { key: "quiz", label: "Quiz questions", type: "lines", lines: [
          { key: "q", label: "Question" }, { key: "a", label: "Option A" }, { key: "b", label: "Option B" }, { key: "c", label: "Option C" },
          { key: "answer", label: "Correct", type: "select", options: ["A", "B", "C"] },
        ] },
      ] },
    ],
  },
  {
    key: "customers", label: "Customers & Contracts", icon: "Building2", screens: [
      { key: "customers", label: "Customers", help: "Every client you work for.", features: [1], collection: "customers", fields: customerFields, addLabel: "New customer" },
      { key: "sites", label: "Sites / Units", help: "The places where your staff are posted.", features: [5], collection: "sites", reads: ["customers"], fields: siteFields, addLabel: "New site" },
      { key: "contracts", label: "Contracts", help: "Agreements and their documents.", features: [2], collection: "contracts", reads: ["customers"], addLabel: "New contract", fields: [
        customerRef,
        { key: "title", label: "Contract title", required: true, table: true },
        { key: "startDate", label: "Start date", type: "date", required: true, table: true },
        { key: "endDate", label: "End date", type: "date", required: true, table: true },
        money("value", "Monthly value (₹)"),
        { key: "document", label: "Signed contract", type: "file", table: true },
        { key: "notes", label: "Notes", type: "textarea" },
      ] },
      { key: "renewals", label: "Renewals", help: "Contracts that have expired or are about to.", features: [3], view: "renewals", reads: ["contracts", "customers"], writes: ["contracts"] },
      { key: "posting", label: "Posting Orders", help: "Send a person to a site and print the order.", features: [4], view: "posting", collection: "postingOrders", reads: ["employees", "sites", "customers"], writes: ["postingOrders", "employees"], addLabel: "New posting order", fields: [
        { key: "number", label: "Order no.", table: true, hint: "Given automatically" },
        employeeRef, siteRef,
        { key: "shift", label: "Shift", type: "select", options: SHIFTS, default: SHIFTS[0], table: true },
        { key: "fromDate", label: "Report from", type: "date", required: true, table: true },
        { key: "instructions", label: "Instructions", type: "textarea" },
      ] },
    ],
  },
  {
    key: "recruitment", label: "Recruitment", icon: "UserPlus", screens: [
      { key: "candidates", label: "Candidates", help: "Enrol a new person with photo and documents.", features: [6, 7, 13, 14], collection: "candidates", reads: ["sites", "customers"], fields: CANDIDATE_FIELDS, addLabel: "Enrol candidate" },
      { key: "approvals", label: "Approvals", help: "Check the details, then approve, reject or send back. Approved people get an employee code and join payroll.", features: [8, 9, 10, 15, 16, 17, 18], view: "approvals", reads: ["candidates", "sites", "customers", "employees"], writes: ["candidates", "employees"] },
      { key: "mobile", label: "Mobile Enrolment", help: "Field staff sign in on their phone and enrol people from anywhere.", features: [11, 12], view: "mobileInfo", reads: ["candidates"], writes: ["candidates"] },
      { key: "letters", label: "ID Cards & Letters", help: "Pick a person and a document, then print.", features: [19, 20, 21, 22, 23, 24], view: "letters", reads: ["employees", "sites", "customers"], writes: ["employees"] },
    ],
  },
  {
    key: "payroll", label: "Payroll", icon: "Wallet", screens: [
      { key: "employees", label: "Employees", help: "Full record of every employee.", features: [25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35], view: "employees", collection: "employees", reads: ["sites", "customers"], fields: EMPLOYEE_FIELDS, addLabel: "Add employee" },
      { key: "clients", label: "Clients", help: "Client details used by payroll.", features: [36, 37], collection: "customers", fields: customerFields, addLabel: "New client" },
      { key: "salaryStructure", label: "Sites & Salary Rules", help: "Pay, PF, ESIC, OT and bonus rules for each site and designation.", features: [38, 39, 40, 41, 42], collection: "structures", reads: ["sites", "customers"], writes: ["structures", "sites"], addLabel: "New salary rule", fields: [
        siteRef,
        { key: "designation", label: "Designation", type: "select", options: DESIGNATIONS, default: DESIGNATIONS[0], required: true, table: true },
        money("basic", "Basic (₹)", 12000), money("da", "DA (₹)", 3000), money("hra", "HRA (₹)", 2000), money("other", "Other (₹)", 500),
        { key: "pf", label: "Deduct PF (12%)", type: "checkbox", default: true, table: true },
        { key: "esic", label: "Deduct ESIC (0.75%)", type: "checkbox", default: true, table: true },
        money("otMultiplier", "OT rate (× normal)", 2),
        money("bonusPct", "Bonus %", 8.33),
      ] },
      { key: "companyBanks", label: "Company Banks", help: "Your own bank accounts (employee accounts are on the employee record).", features: [43], collection: "companyBanks", addLabel: "New account", fields: [
        { ...company, table: true }, { key: "bank", label: "Bank", required: true, table: true }, { key: "account", label: "Account number", table: true }, { key: "ifsc", label: "IFSC", table: true }, { key: "branch", label: "Branch", table: true },
      ] },
      { key: "lwfRates", label: "State LWF", help: "Labour Welfare Fund amount for each state. Sample values — confirm with your consultant.", features: [44], collection: "lwfRates", addLabel: "New state", fields: [
        { key: "state", label: "State", type: "select", options: STATES, required: true, table: true }, money("employee", "Employee (₹)"), money("employer", "Employer (₹)"),
        { key: "month", label: "Deducted in month (1-12)", type: "number", default: 12, table: true },
      ] },
      { key: "attendance", label: "Attendance", help: "Muster roll by site. Mark everyone in one click, then change the exceptions.", features: [45, 46, 47, 48, 49, 50], view: "attendance", reads: ["employees", "sites", "customers", "attendance"], writes: ["attendance"] },
      { key: "salary", label: "Salary", help: "Salary worked out from attendance. Print slips or export to Excel.", features: [51, 52, 53, 54], view: "salary", reads: ["employees", "sites", "customers", "attendance", "structures", "advances", "fines", "damages", "lwfRates", "extraPay"] },
      { key: "extraPay", label: "Bonus & Arrears", help: "Bonus, arrear and supplementary salary entries.", features: [54, 55], collection: "extraPay", reads: ["employees"], addLabel: "Add payment", fields: [
        employeeRef, { key: "month", label: "Month (YYYY-MM)", required: true, table: true, default: "2026-11" },
        { key: "type", label: "Type", type: "select", options: ["Bonus", "Arrear", "Supplementary salary"], default: "Bonus", table: true },
        money("amount", "Amount (₹)"), { key: "reason", label: "Reason", table: true },
      ] },
      { key: "bankFile", label: "Bank Payment File", help: "Net salary of everyone with their bank details, as a file to upload to the bank.", features: [], view: "bankFile", reads: ["employees", "sites", "customers", "attendance", "structures", "advances", "fines", "damages", "lwfRates", "extraPay"] },
      { key: "settlement", label: "Final Settlement", help: "Last salary, leave encashment, bonus and gratuity for someone who is leaving.", features: [], view: "settlement", collection: "settlements", reads: ["employees", "sites", "customers", "attendance", "structures", "advances", "fines", "damages", "lwfRates", "extraPay"] },
      { key: "monthClose", label: "Month Close", help: "Lock a finished month so attendance, advances and fines cannot be changed afterwards.", features: [], view: "monthClose", collection: "monthLocks", reads: ["employees", "sites", "customers", "attendance", "structures", "advances", "fines", "damages", "lwfRates", "extraPay"] },
      { key: "minWages", label: "Minimum Wages", help: "Minimum monthly wage for each state and skill level. Sample values: update them when the government revises them.", features: [], collection: "minWages", addLabel: "New rate", fields: [
        { key: "state", label: "State", type: "select", options: STATES, required: true, table: true },
        { key: "skill", label: "Skill level", type: "select", options: SKILLS, required: true, table: true },
        money("monthly", "Minimum monthly wage, basic + DA (₹)"),
      ] },
      { key: "wageCheck", label: "Minimum Wage Check", help: "Salary rules that pay less than the minimum wage of the site's state.", features: [], view: "wageCheck", reads: ["structures", "sites", "customers", "minWages"] },
      { key: "reports", label: "MIS Reports", help: "Ready-made payroll reports. Every one exports to Excel.", features: [56, 57, 58, 59, 60, 61], view: "reports", reads: ["employees", "sites", "customers", "attendance", "structures", "advances", "fines", "damages", "lwfRates", "extraPay"] },
    ],
  },
  {
    key: "billing", label: "Billing", icon: "Receipt", screens: [
      { key: "setup", label: "Billing Setup", help: "Rates, GST and terms for each client.", features: [62], collection: "billingSetups", reads: ["customers", "billTemplates", "enclosures"], addLabel: "New billing setup", fields: [
        customerRef,
        { key: "gstType", label: "GST type", type: "select", options: ["CGST + SGST", "IGST"], default: "CGST + SGST", table: true },
        money("gstRate", "GST %", 18), money("creditDays", "Credit days", 15),
        { key: "templateId", label: "Bill template", type: "ref", ref: "billTemplates", table: true },
        { key: "enclosureIds", label: "Enclosures to attach", type: "multiref", ref: "enclosures" },
        { key: "rates", label: "Monthly rate per person", type: "lines", lines: [
          { key: "designation", label: "Designation", type: "select", options: DESIGNATIONS }, { key: "rate", label: "Rate (₹ / month)", type: "number" },
        ] },
      ] },
      { key: "templates", label: "Bill Templates", help: "Heading, terms and footer used on printed bills.", features: [63], collection: "billTemplates", addLabel: "New template", fields: [
        { key: "name", label: "Template name", required: true, table: true }, { key: "heading", label: "Bill heading", default: "TAX INVOICE", table: true },
        { key: "terms", label: "Terms", type: "textarea", table: true }, { key: "footer", label: "Footer line" },
      ] },
      { key: "enclosures", label: "Enclosures", help: "Papers sent with the bill, listed at the bottom of the print.", features: [64], collection: "enclosures", addLabel: "New enclosure", fields: [
        { key: "name", label: "Enclosure", required: true, table: true }, { key: "description", label: "Description", table: true },
      ] },
      { key: "pending", label: "Pending Bills", help: "Sites not yet billed for the month. One click makes the bill.", features: [65], view: "pendingBills", reads: ["customers", "sites", "employees", "attendance", "billingSetups", "bills", "billTemplates", "enclosures"], writes: ["bills"] },
      { key: "bills", label: "Bills Done", help: "All bills raised, with tax split.", features: [66, 67], view: "bills", reads: ["bills", "customers", "sites", "billTemplates", "enclosures", "receipts", "creditNotes"] },
      { key: "receipts", label: "Payment Entry", help: "Record money received against a bill.", features: [68], view: "receipts", collection: "receipts", reads: ["bills", "customers", "creditNotes"], addLabel: "Enter payment", fields: [
        { key: "number", label: "Receipt no.", table: true, hint: "Given automatically" },
        { key: "billId", label: "Bill", type: "ref", ref: "bills", required: true, table: true },
        { key: "date", label: "Received on", type: "date", required: true, table: true },
        money("amount", "Amount received (₹)"),
        money("tds", "TDS deducted by client (₹)"),
        { key: "mode", label: "Mode", type: "select", options: ["Bank transfer", "Cheque", "UPI", "Cash"], default: "Bank transfer", table: true },
        { key: "ref", label: "Reference no.", table: true },
      ] },
      { key: "outstanding", label: "Outstanding", help: "What each client still owes, month by month for 12 months.", features: [69], view: "outstanding", reads: ["customers", "bills", "receipts", "creditNotes"] },
      { key: "collections", label: "Collections", help: "Who owes you, how overdue it is, and a one-click reminder to the client.", features: [], view: "collections", reads: ["customers", "bills", "receipts", "creditNotes"] },
      { key: "profit", label: "Site Profitability", help: "What each client and site brings in against what its staff cost. Shows where you make or lose money.", features: [], view: "profit", reads: ["bills", "receipts", "employees", "sites", "customers", "attendance", "structures", "advances", "fines", "damages", "lwfRates", "extraPay"] },
      { key: "forecast", label: "Trends & Forecast", help: "Pick any period to see what happened, then see where billing, cash, people and margin are heading, and test plans before you commit.", features: [], view: "forecast", reads: ["bills", "receipts", "creditNotes", "employees", "sites", "customers", "attendance", "structures", "advances", "fines", "damages", "lwfRates", "extraPay"] },
      { key: "ledger", label: "Client Ledger", help: "Opening balance, bills and payments for one client.", features: [70], view: "ledger", reads: ["customers", "bills", "receipts", "creditNotes"] },
      { key: "notes", label: "Credit / Debit Notes", help: "Reduce or increase what a client owes without changing a bill: discounts, penalties, corrections.", features: [], view: "notes", collection: "creditNotes", reads: ["customers", "bills"], addLabel: "New note", fields: [
        { key: "number", label: "Note no.", table: true, hint: "Given automatically" },
        { key: "type", label: "Type", type: "select", options: ["Credit note", "Debit note"], default: "Credit note", table: true },
        customerRef,
        { key: "billId", label: "Against bill (optional)", type: "ref", ref: "bills", table: true },
        { key: "date", label: "Date", type: "date", required: true, table: true },
        money("taxable", "Amount before GST (₹)"), money("gst", "GST on it (₹)"),
        { key: "reason", label: "Reason", table: true },
      ] },
    ],
  },
  {
    key: "operations", label: "Operations", icon: "MapPin", screens: [
      { key: "coverage", label: "Today's Coverage", help: "Who is present, absent or not yet marked today, and which sites are short-staffed.", features: [], view: "coverage", reads: ["employees", "sites", "customers", "attendance", "checkins"] },
      { key: "tracking", label: "Live Tracking", help: "Where field officers are today and everything they did.", features: [71, 72, 73], view: "tracking", reads: ["duty", "sites", "employees", "customers", "trails"] },
      { key: "markDuty", label: "Mark Duty", help: "Field officer records duty with a photo and location.", features: [74], view: "markDuty", reads: ["employees", "sites", "customers", "duty"], writes: ["duty"] },
      { key: "checkins", label: "Self Check-ins", help: "Where people checked themselves in. Accept the ones outside the site area or without a clear location.", features: [], view: "checkinReview", reads: ["checkins", "employees", "sites", "customers"] },
      { key: "dutyReports", label: "Duty Reports", help: "Every duty entry with photo, place and time.", features: [75], view: "dutyReports", reads: ["duty", "sites", "employees", "customers"] },
      { key: "officerMuster", label: "Officer Muster", help: "Which days each officer was on duty.", features: [76], view: "officerMuster", reads: ["duty", "employees"] },
      { key: "questions", label: "Activities & Questions", help: "What should be checked during a site visit.", features: [77], collection: "questions", addLabel: "New question", fields: [
        { key: "activity", label: "Activity", required: true, table: true }, { key: "question", label: "Question", required: true, table: true },
        { key: "answerType", label: "Answer type", type: "select", options: ["Yes / No", "Rating 1-5", "Text"], default: "Yes / No", table: true },
      ] },
      { key: "mapping", label: "Map to Sites", help: "Choose which questions apply to each site.", features: [78], collection: "mappings", reads: ["sites", "customers", "questions"], addLabel: "Map a site", fields: [
        siteRef, { key: "questionIds", label: "Questions for this site", type: "multiref", ref: "questions", table: true },
      ] },
      { key: "siteReports", label: "Site Reports", help: "Visit reports from all sites.", features: [79], view: "siteReports", reads: ["siteReports", "sites", "customers", "mappings", "questions"], writes: ["siteReports"] },
    ],
  },
  {
    key: "sales", label: "Sales", icon: "TrendingUp", screens: [
      { key: "enquiries", label: "Enquiries", help: "Enquiries from the website and phone. Turn a good one into a lead.", features: [80, 81], view: "enquiries", collection: "enquiries", writes: ["leads"], addLabel: "New enquiry", fields: [
        { key: "name", label: "Contact name", required: true, table: true }, { key: "organisation", label: "Organisation", table: true },
        { key: "phone", label: "Phone", required: true, table: true }, { key: "email", label: "Email" }, { key: "city", label: "City", table: true },
        { key: "requirement", label: "What do they need?", type: "textarea", table: true },
        { key: "source", label: "Source", type: "select", options: ["Website", "Phone", "Walk-in", "Referral"], default: "Phone", table: true },
        { key: "status", label: "Status", type: "select", options: ["New", "Converted", "Not interested"], default: "New", table: true },
      ] },
      { key: "leads", label: "Leads", help: "People interested in your services.", features: [82], view: "leads", collection: "leads", writes: ["opportunities"], addLabel: "New lead", fields: [
        { key: "name", label: "Contact name", required: true, table: true }, { key: "organisation", label: "Organisation", table: true },
        { key: "phone", label: "Phone", table: true }, { key: "owner", label: "Handled by", table: true },
        { key: "status", label: "Status", type: "select", options: ["New", "Contacted", "Qualified", "Lost"], default: "New", table: true },
        { key: "notes", label: "Notes", type: "textarea" },
      ] },
      { key: "opportunities", label: "Opportunities", help: "Deals in progress. Move each one along the stages.", features: [83], view: "pipeline", collection: "opportunities", reads: ["leads"], addLabel: "New opportunity", fields: [
        { key: "title", label: "Deal", required: true, table: true }, { key: "leadId", label: "Lead", type: "ref", ref: "leads", table: true },
        money("value", "Monthly value (₹)"),
        { key: "stage", label: "Stage", type: "select", options: ["Site survey", "Quotation", "Negotiation", "Won", "Lost"], default: "Site survey", table: true },
        { key: "closeDate", label: "Expected closing", type: "date", table: true },
      ] },
      { key: "followups", label: "Follow-ups", help: "Who to call or visit next.", features: [84], view: "followups", collection: "followups", reads: ["leads"], addLabel: "New follow-up", fields: [
        { key: "leadId", label: "Lead", type: "ref", ref: "leads", required: true, table: true }, { key: "date", label: "Date", type: "date", required: true, table: true },
        { key: "type", label: "Type", type: "select", options: ["Call", "Visit", "Email", "WhatsApp"], default: "Call", table: true },
        { key: "note", label: "Note", table: true }, { key: "done", label: "Done", type: "checkbox", default: false, table: true },
      ] },
    ],
  },
  {
    key: "control", label: "Control Panel", icon: "ShieldCheck", screens: [
      { key: "users", label: "Users & Access", help: "Create logins, choose what each person can open, switch them on or off.", features: [85, 86, 87, 88, 89], view: "users" },
      { key: "audit", label: "Audit Trail", help: "Who changed what, and when.", features: [], view: "auditLog", reads: ["auditLog"] },
      { key: "outbox", label: "Notifications Sent", help: "Emails and WhatsApp / SMS messages the system has sent or tried to send.", features: [], view: "outbox", reads: ["outbox"] },
    ],
  },
  {
    key: "compliance", label: "Compliance", icon: "FileCheck2", screens: [
      { key: "challans", label: "PF & ESIC Challans", help: "Pick the month and filters, then download the PF text file or ESIC Excel.", features: [90, 91, 92, 93], view: "challans", reads: ["employees", "sites", "customers", "attendance", "structures", "advances", "fines", "damages", "lwfRates", "extraPay"] },
      { key: "lwf", label: "LWF Reports", help: "Labour Welfare Fund by month or year, plus KYC list.", features: [94, 95], view: "lwf", reads: ["employees", "sites", "customers", "lwfRates"] },
      { key: "registers", label: "Forms & Registers", help: "PF forms, statutory registers and certificates, ready to print or export.", features: [96, 97, 98, 99, 100, 101, 102, 103, 104], view: "registers", reads: ["employees", "sites", "customers", "attendance", "structures", "advances", "fines", "damages", "compensation", "lwfRates", "extraPay"] },
      { key: "expiry", label: "Expiry Alerts", help: "Contracts, police verification and licences that are about to lapse or already have.", features: [], view: "expiryAlerts", reads: ["employees", "contracts", "customers", "sites"] },
      chargeScreen("advances", "Advances", "Money given in advance and how much is recovered every month.", 101, [money("monthlyRecovery", "Recover per month (₹)", 1000)]),
      chargeScreen("fines", "Fines", "Fines taken from salary.", 103),
      chargeScreen("damages", "Damage & Loss", "Recovery for damaged or lost property.", 102),
      chargeScreen("compensation", "Workmen Compensation", "Accident and injury compensation entries.", 100, [{ key: "injury", label: "Injury", table: true }]),
    ],
  },
  {
    key: "inventory", label: "Inventory", icon: "Package", screens: [
      { key: "vendors", label: "Vendors", help: "Suppliers you buy from.", features: [105], collection: "vendors", addLabel: "New vendor", fields: [
        { key: "name", label: "Vendor name", required: true, table: true }, { key: "contact", label: "Contact person", table: true }, { key: "phone", label: "Phone", table: true },
        { key: "gstin", label: "GSTIN", table: true }, { key: "address", label: "Address", type: "textarea" },
      ] },
      { key: "items", label: "Items & Prices", help: "Uniforms, cleaning material and machinery, by size, colour and vendor.", features: [106, 110, 113], view: "items", collection: "items", reads: ["vendors"], addLabel: "New item", fields: [
        { key: "name", label: "Item", required: true, table: true }, { key: "category", label: "Category", type: "select", options: ITEM_CATEGORIES, default: ITEM_CATEGORIES[0], table: true },
        { key: "size", label: "Size", table: true }, { key: "colour", label: "Colour", table: true },
        { key: "vendorId", label: "Vendor", type: "ref", ref: "vendors", table: true }, money("price", "Price (₹)"), money("reorderLevel", "Re-order when below", 10),
      ] },
      { key: "purchaseOrders", label: "Purchase Orders", help: "Order many items at once; each order gets its own number.", features: [107, 108], view: "purchaseOrders", collection: "purchaseOrders", reads: ["vendors", "items", "movements"], addLabel: "New purchase order", fields: [
        { key: "number", label: "PO no.", table: true, hint: "Given automatically" },
        { key: "vendorId", label: "Vendor", type: "ref", ref: "vendors", required: true, table: true },
        { key: "date", label: "Date", type: "date", required: true, table: true },
        { key: "branch", label: "Deliver to branch", type: "select", options: BRANCHES, default: BRANCHES[0], table: true },
        { key: "lines", label: "Items", type: "lines", required: true, lines: [
          { key: "itemId", label: "Item", type: "ref", ref: "items" }, { key: "qty", label: "Qty", type: "number" }, { key: "price", label: "Price (₹)", type: "number" },
        ] },
      ] },
      { key: "receive", label: "Receive Goods", help: "Take stock in against a purchase order.", features: [111, 114], view: "receive", reads: ["purchaseOrders", "vendors", "items", "movements"], writes: ["movements"] },
      { key: "stock", label: "Branch Stock", help: "What each branch has right now.", features: [112], view: "stock", reads: ["items", "vendors", "movements"] },
      { key: "moves", label: "Issue & Return", help: "Give items to sites and staff, take them back, or send them back to the vendor.", features: [109, 115, 116, 117, 118], view: "moves", reads: ["items", "vendors", "sites", "customers", "employees", "movements"], writes: ["movements"] },
    ],
  },
];

export const screenKey = (m: Module, s: Screen) => `${m.key}.${s.key}`;
export const ALL_SCREEN_KEYS = MODULES.flatMap((m) => m.screens.map((s) => screenKey(m, s)));
/** Screens an administrator grants; the self-service ones come from the person's place in the organisation. */
export const BUSINESS_SCREEN_KEYS = MODULES.filter((m) => !m.self).flatMap((m) => m.screens.map((s) => screenKey(m, s)));
export const selfScreenKeys = (who: { manager: boolean; hr: boolean; admin: boolean }) =>
  MODULES.filter((m) => m.self).flatMap((m) => m.screens.filter((s) => !s.who || who.admin || (s.who === "manager" && (who.manager || who.hr)) || (s.who === "hr" && who.hr)).map((s) => screenKey(m, s)));
export const COLLECTIONS = Array.from(new Set(MODULES.flatMap((m) => m.screens.flatMap((s) => [s.collection, ...(s.reads ?? []), ...(s.writes ?? [])]).filter(Boolean) as string[])));

/** Which collections a user with these screen keys may read / change. */
export function collectionAccess(access: string[]) {
  const read = new Set<string>(), write = new Set<string>();
  for (const m of MODULES) for (const s of m.screens) {
    if (!access.includes(screenKey(m, s))) continue;
    const writes = [...(s.collection ? [s.collection] : []), ...(s.writes ?? [])];
    writes.forEach((c) => write.add(c));
    const refs = (s.fields ?? []).flatMap((f) => [f.ref, ...(f.lines ?? []).map((l) => l.ref)]);
    [s.collection, ...(s.reads ?? []), ...writes, ...refs].forEach((c) => c && read.add(c));
  }
  return { read, write };
}

/** Collections whose records get a running number from the server. */
export const NUMBERED: Record<string, { field: string; prefix: string }> = {
  postingOrders: { field: "number", prefix: "PST" },
  bills: { field: "number", prefix: "INV" },
  receipts: { field: "number", prefix: "RCT" },
  purchaseOrders: { field: "number", prefix: "PO" },
  employees: { field: "code", prefix: "EMP" },
  creditNotes: { field: "number", prefix: "CN" },
};
