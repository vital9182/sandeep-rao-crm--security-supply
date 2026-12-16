// What each demo login is for, in everyday words. Used by the overview page, the role pages and the phone view.
export type Phone = { label: string; path: string; what: string };
export type Step = { who: string; does: string; note: string };
export type Role = {
  id: string; title: string; person: string; group: "Leadership" | "On the ground" | "Office teams";
  oneLine: string; story: { heading: string; text: string }; steps: Step[]; can: string[]; phone: Phone[]; try: string;
};

export const DEMO_PASSWORD = "Demo@2026";

const ATTENDANCE: Phone = { label: "Check in / out", path: "/services/attendance", what: "One big button. The phone's location proves you are at the site." };
const REQUESTS: Phone = { label: "Requests and leave", path: "/services/requests", what: "Ask for leave, uniform or an ID card and watch where it has reached." };
const TASKS: Phone = { label: "My tasks", path: "/tasks/board", what: "See work given to you, accept it, update it, finish it." };
const PAY: Phone = { label: "Salary slip and ID card", path: "/services/documents", what: "Download your own salary slip, ID card and letters." };
const LEARN: Phone = { label: "Training", path: "/learning/mine", what: "Watch a short lesson and pass a quiz." };
const APPROVE: Phone = { label: "Approvals", path: "/services/approvals", what: "Approve or reject your team's requests in one tap." };
const SCORE: Phone = { label: "Team performance", path: "/tasks/performance", what: "Who is doing well, what is late, what to do next." };

const leader = (extra: Phone[]) => [...extra, SCORE, APPROVE, TASKS];

export const ROLES: Role[] = [
  {
    id: "ceo", title: "Chief Executive Officer", person: "Devendra Rathore", group: "Leadership",
    oneLine: "Sees the whole company on one screen and where the money and risk are.",
    story: { heading: "Think of a shop owner with 38 shops", text: "He cannot visit all 38 every morning. This screen is his morning round: which site is short of guards, which client has not paid, and which licence is about to expire." },
    steps: [
      { who: "CEO", does: "Opens the home screen", note: "Today's attendance, money due and warnings are already there" },
      { who: "System", does: "Writes an AI briefing", note: "Plain sentences: what needs attention today" },
      { who: "CEO", does: "Opens Trends & Forecast", note: "Picks last 3, 6 or 12 months and tries 'what if' plans" },
      { who: "CEO", does: "Gives work to the Managing Director", note: "It waits until it is accepted, with a date" },
      { who: "System", does: "Tracks it to the end", note: "Late work goes red and shows in the performance score" },
    ],
    can: ["Everything the company has", "AI briefing and forecast", "Performance of every team", "Control who can see what"],
    phone: leader([]), try: "Open Home, read the AI briefing, then Billing > Trends & Forecast.",
  },
  {
    id: "admin", title: "Managing Director", person: "Vikram Malhotra", group: "Leadership",
    oneLine: "Runs the business day to day and controls who can see and change what.",
    story: { heading: "Like the head of a household who holds the keys", text: "He decides who gets which key: the accountant gets the money cupboard, HR gets the staff files, a guard gets only his own locker. Every change is written down with a name." },
    steps: [
      { who: "MD", does: "Creates a user and ticks screens", note: "Control Panel > Users" },
      { who: "Team", does: "Works only inside their screens", note: "The server refuses anything else" },
      { who: "System", does: "Records every change", note: "Audit log: who, what, when" },
      { who: "MD", does: "Reviews dashboards and forecast", note: "Cover, billing, collections, profit per client" },
      { who: "MD", does: "Closes the month", note: "After that, old attendance and salary cannot be changed" },
    ],
    can: ["All modules and Control Panel", "Users and access rights", "Audit log", "Profit for each client"],
    phone: leader([]), try: "Open Control Panel > Users, then Billing > Profit.",
  },
  {
    id: "ad", title: "Associate Director", person: "Neha Sethi", group: "Leadership",
    oneLine: "Makes sure every department is delivering, without touching system settings.",
    story: { heading: "Like a school vice-principal", text: "Teachers report to her, she checks each class is running, and only the hard problems go up to the principal." },
    steps: [
      { who: "Associate Director", does: "Gives work to branch and department heads", note: "With a due date and importance" },
      { who: "Heads", does: "Accept or decline with a reason", note: "Nothing is silently ignored" },
      { who: "System", does: "Escalates late requests", note: "A request not decided in time moves up one level" },
      { who: "Associate Director", does: "Checks finished work and rates it 1 to 5", note: "Only checked work counts fully" },
      { who: "System", does: "Ranks people fairly", note: "Guards are compared with guards, officers with officers" },
    ],
    can: ["All business modules", "Performance Dashboard", "Approvals and escalations", "No Control Panel"],
    phone: leader([]), try: "Open Tasks > Performance Dashboard > Manager Action Queue.",
  },
  {
    id: "bm", title: "Branch Manager (Gurugram, Noida)", person: "Sanjay Yadav", group: "On the ground",
    oneLine: "Keeps every site in the branch fully staffed, every day.",
    story: { heading: "Like a cricket captain before a match", text: "If one player is missing he finds a replacement before play starts. Here the screen shows which site is short right now and who is missing." },
    steps: [
      { who: "Guards", does: "Check in from their phones", note: "Location is matched with the site" },
      { who: "Branch Manager", does: "Opens Today's Coverage", note: "Sites below strength are on top" },
      { who: "Branch Manager", does: "Arranges a reliever", note: "Gives a task to the field officer" },
      { who: "Branch Manager", does: "Approves leave and requests", note: "Before they become late" },
      { who: "System", does: "Sends attendance to salary", note: "No paper muster, no retyping" },
    ],
    can: ["Only their own branch's sites and people", "Today's Coverage and live map", "Check-in review", "Recruitment and attendance", "Own team's tasks and approvals"],
    phone: [{ label: "Today's coverage", path: "/operations/coverage", what: "Which site is short right now." }, { label: "Review check-ins", path: "/operations/checkins", what: "Accept or reject check-ins made outside the site." }, APPROVE, SCORE, TASKS],
    try: "Open Operations > Today's Coverage and see which site is short.",
  },
  {
    id: "bmbhiwadi", title: "Branch Manager (Bhiwadi)", person: "Mahender Chauhan", group: "On the ground",
    oneLine: "The same job for another branch, and sees only that branch's people.",
    story: { heading: "Two bank branches, two separate counters", text: "The Bhiwadi manager runs Bhiwadi. He does not handle Gurugram's staff, so each branch stays responsible for its own work." },
    steps: [
      { who: "Bhiwadi staff", does: "Check in at Bhiwadi sites", note: "" },
      { who: "Branch Manager", does: "Sees his own team", note: "Scores and tasks of people who report to him" },
      { who: "Branch Manager", does: "Enrols a new joiner", note: "Recruitment screens" },
      { who: "Branch Manager", does: "Marks and corrects attendance", note: "Until the month is closed" },
    ],
    can: ["Operations screens", "Recruitment", "Attendance", "Own team's tasks and approvals"],
    phone: [{ label: "Today's coverage", path: "/operations/coverage", what: "Which site is short right now." }, APPROVE, SCORE, TASKS],
    try: "Open Tasks > Performance Dashboard to see only the Bhiwadi team.",
  },
  {
    id: "field", title: "Field Officer", person: "Rajesh Kumar", group: "On the ground",
    oneLine: "Moves between sites: joins new guards, marks duty and reports problems, all from the phone.",
    story: { heading: "Like a delivery person with a phone, not a desk", text: "He meets a young man who wants a job at a site gate. He takes his photo and details on the phone right there; the office receives it the same minute." },
    steps: [
      { who: "Field Officer", does: "Reaches a site and checks in", note: "GPS proves the visit" },
      { who: "Field Officer", does: "Marks who is on duty", note: "Even for guards without a smartphone" },
      { who: "Field Officer", does: "Enrols a new candidate", note: "Photo and ID from the phone camera" },
      { who: "HR", does: "Verifies and approves", note: "Offer letter and ID card are generated" },
      { who: "Field Officer", does: "Files a visit report", note: "Client complaints reach the office at once" },
    ],
    can: ["Only their own branch", "Mobile enrolment", "Mark duty for guards", "Duty and site reports", "Own check-in and tasks"],
    phone: [ATTENDANCE, { label: "Mark duty", path: "/operations/markDuty", what: "Mark guards present at the site." }, { label: "Enrol a new guard", path: "/m", what: "Photo and details of a job seeker, on the spot." }, { label: "Site report", path: "/operations/siteReports", what: "Write what you saw at the site." }, TASKS],
    try: "Open the phone view and enrol a candidate.",
  },
  {
    id: "supervisor", title: "Site Supervisor", person: "Supervisor at a client site", group: "On the ground",
    oneLine: "Looks after the guards at one site and is the first to approve their requests.",
    story: { heading: "Like a class monitor who knows everyone", text: "When a guard wants leave, the supervisor knows whether the gate can manage without him, so the request comes here first." },
    steps: [
      { who: "Guard", does: "Asks for leave from the phone", note: "" },
      { who: "Supervisor", does: "Gets it in Approvals", note: "Approves or rejects with a reason" },
      { who: "HR", does: "Gives the final approval", note: "Leave balance updates by itself" },
      { who: "Supervisor", does: "Gives small jobs to guards", note: "Check fire extinguishers, keep the register" },
    ],
    can: ["Own attendance and pay", "Approve the team's requests", "Give and check tasks", "Training"],
    phone: [ATTENDANCE, APPROVE, TASKS, REQUESTS, PAY], try: "Open Approvals on the phone view.",
  },
  {
    id: "guard", title: "Security Guard", person: "Guard at a client site", group: "On the ground",
    oneLine: "Checks in, asks for leave or uniform and sees salary, without visiting the office.",
    story: { heading: "Ramu guards a factory gate at 8 pm", text: "He opens the link on his phone and presses Check In. The phone knows he is at the factory, so he is marked present. His shoes are torn, so he asks for new ones from the same phone and can see who has to act." },
    steps: [
      { who: "Guard", does: "Presses Check In at the gate", note: "Phone asks for location permission" },
      { who: "System", does: "Measures distance from the site", note: "Inside the circle: present. Outside: supervisor reviews" },
      { who: "Guard", does: "Raises a request", note: "Leave, uniform, ID card, salary question" },
      { who: "Supervisor, then HR", does: "Act on it within fixed hours", note: "Late requests move up automatically" },
      { who: "Guard", does: "Downloads the salary slip", note: "Built from the same attendance" },
    ],
    can: ["Check in and out", "Leave and requests", "Salary slip and ID card", "Short training videos"],
    phone: [ATTENDANCE, REQUESTS, TASKS, PAY, LEARN], try: "Open the phone view and press Check In.",
  },
  {
    id: "hr", title: "HR Manager", person: "Swathi Nair", group: "Office teams",
    oneLine: "Hiring, salary and legal papers for about 1,100 people without spreadsheets.",
    story: { heading: "Like a class register that does the report cards itself", text: "Attendance is already recorded at the gate. At month end salary, PF and ESIC are worked out from it, so nobody copies numbers by hand." },
    steps: [
      { who: "HR", does: "Approves a new candidate", note: "Becomes an employee with code, letter and ID card" },
      { who: "System", does: "Collects attendance all month", note: "From phones and field officers" },
      { who: "HR", does: "Runs salary", note: "Overtime, advances, fines, PF, ESIC applied" },
      { who: "HR", does: "Checks minimum wage", note: "Anyone paid below the rule is flagged" },
      { who: "System", does: "Warns before papers expire", note: "Police verification and gun licences" },
    ],
    can: ["Recruitment", "Payroll", "Compliance and expiry alerts", "Final approval of requests"],
    phone: [APPROVE, TASKS, ATTENDANCE, REQUESTS], try: "Open Payroll > Salary, then Compliance > Expiry Alerts.",
  },
  {
    id: "accounts", title: "Accounts Manager", person: "Ritesh Agarwal", group: "Office teams",
    oneLine: "Bills every client from real attendance and follows up unpaid money.",
    story: { heading: "Like a milkman's monthly bill", text: "The bill is for the days milk was actually delivered. Here the client is billed for the guards who actually stood on duty, with GST added." },
    steps: [
      { who: "System", does: "Has the attendance of each site", note: "" },
      { who: "Accounts", does: "Creates bills in one go", note: "GST, enclosures and e-invoice file" },
      { who: "Client", does: "Pays", note: "Receipt is entered against the bill" },
      { who: "Accounts", does: "Chases overdue money", note: "Sorted by how old it is, with reminders" },
      { who: "Accounts", does: "Makes the bank file for salary", note: "Then closes the month" },
    ],
    can: ["Billing and receipts", "Outstanding and collections", "Salary bank file", "Statutory challans"],
    phone: [APPROVE, TASKS, REQUESTS], try: "Open Billing > Collections.",
  },
  {
    id: "crm", title: "CRM and Support Head", person: "Pooja Arora", group: "Office teams",
    oneLine: "Keeps clients happy and contracts renewed.",
    story: { heading: "Like remembering every customer's renewal date", text: "A gym reminds you before your membership ends. This reminds the team before a client's contract ends, so it is not lost by forgetting." },
    steps: [
      { who: "Client", does: "Complains or asks for a change", note: "" },
      { who: "CRM", does: "Records it and gives a task", note: "With a due date" },
      { who: "Field team", does: "Visits and files a site report", note: "" },
      { who: "System", does: "Warns 60 days before contract end", note: "Renewals screen" },
    ],
    can: ["Clients, sites and contracts", "Renewals", "Site reports", "Own tasks and requests"],
    phone: [{ label: "Site reports", path: "/operations/siteReports", what: "What officers saw at client sites." }, TASKS, REQUESTS], try: "Open Customers & Contracts > Renewals.",
  },
  {
    id: "bd", title: "Business Development", person: "Amit Bansal", group: "Office teams",
    oneLine: "Turns enquiries into new clients.",
    story: { heading: "Like a notebook that never forgets to call back", text: "Someone asks for 10 guards. It is written once, and the system shows every day who must be called back until they say yes or no." },
    steps: [
      { who: "Prospect", does: "Fills the public enquiry form", note: "No login needed" },
      { who: "BD", does: "Converts it into a lead", note: "" },
      { who: "BD", does: "Notes each call and next date", note: "Follow-ups list" },
      { who: "BD", does: "Wins the opportunity", note: "Becomes a client and contract" },
    ],
    can: ["Enquiries and leads", "Opportunities", "Follow-ups"],
    phone: [{ label: "Follow-ups", path: "/sales/followups", what: "Who to call today." }, TASKS, ATTENDANCE, REQUESTS], try: "Open Sales > Leads and Follow-ups.",
  },
  {
    id: "marketing", title: "Digital Marketing", person: "Isha Verma", group: "Office teams",
    oneLine: "Brings in enquiries and sees which ones turned into business.",
    story: { heading: "Like counting who came in after seeing your poster", text: "Every enquiry is kept with where it stands, so effort is not wasted on leads nobody followed." },
    steps: [
      { who: "Marketing", does: "Runs a campaign", note: "Shares the enquiry form link" },
      { who: "Prospect", does: "Fills the form", note: "" },
      { who: "BD", does: "Follows up", note: "" },
      { who: "Marketing", does: "Checks results", note: "Leads and opportunities" },
    ],
    can: ["Sales screens", "Own tasks and requests"], phone: [TASKS, REQUESTS, ATTENDANCE], try: "Open Sales > Enquiries.",
  },
  {
    id: "gem", title: "GeM and Tenders", person: "Manoj Gupta", group: "Office teams",
    oneLine: "Handles government tenders and the contracts won from them.",
    story: { heading: "Like a student tracking exam form last dates", text: "Miss a tender date and the chance is gone. Each one is tracked with its next action." },
    steps: [
      { who: "Executive", does: "Records a tender as an opportunity", note: "" },
      { who: "Executive", does: "Sets follow-up dates", note: "" },
      { who: "Manager", does: "Gives preparation tasks", note: "" },
      { who: "Executive", does: "Adds the contract when won", note: "" },
    ],
    can: ["Sales screens", "Contracts", "Own tasks and requests"], phone: [TASKS, REQUESTS, ATTENDANCE], try: "Open Sales > Opportunities.",
  },
];

export const roleById = (id?: string) => ROLES.find((r) => r.id === id);
