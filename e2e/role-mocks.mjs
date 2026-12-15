// A mocked API with one person of every role and made-up work, so each role's screens can be checked in a browser.
// Used by the role and phone tests (never touches a real database).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

export const ist = (offset = 0) => new Date(Date.now() + 5.5 * 3600e3 + offset * 86400e3).toISOString().slice(0, 10);
const iso = (d) => new Date(Date.now() + d * 86400000).toISOString();
export const today = ist();

const u = (id, firstName, userType, team) => ({ id, firstName, lastName: '', email: `${id}@example.com`, userType, role: 'editor', team, workPattern: 'mon-sat', shareholdingPercent: '0', profileImageUrl: null });
export const P = {
  founder: u('f1', 'Fiona', 'founder', null),
  chief: u('c1', 'Cora', 'chief_of_staff', 'Chief of Staff'),
  lead: u('l1', 'Lena', 'team_lead', 'Sales'),
  acc: u('a1', 'Asha', 'accountant', 'Accounts'),
  hr: u('h1', 'Hema', 'hr', 'HR'),
  seller: u('s1', 'Akruti', 'employee', 'Sales'),
  seller2: u('s2', 'Megha', 'employee', 'Sales'),
  pooja: { ...u('p1', 'Pooja', 'employee', 'Sales'), leadDeskAccess: true },
  sonia: { ...u('so1', 'Sonia', 'employee', 'MIS'), leadDeskAccess: true },
  dev: u('d1', 'Dee', 'employee', 'Development'),
  vital: u('v1', 'Vital', 'founder', null),
  kunal: { ...u('k1', 'Kunal', 'founder', null), lastName: 'Mishra' },
};
export const users = Object.values(P);

const clients = [
  { id: 'c1', name: 'Hot Co', ownerId: 'f1', industry: 'Retail', stage: 'Hot', averageProgress: '40', expectedRevenue: '100000', revenueTotal: '25000', createdAt: iso(-20), updatedAt: iso(-1), contactName: 'A', contactEmail: 'a@x.com', contactPhone: '1' },
  { id: 'c2', name: 'Warm Co with a very long company name that must wrap on phones', ownerId: 'f1', industry: 'IT', stage: 'Warm', averageProgress: '10', expectedRevenue: '50000', revenueTotal: '0', createdAt: iso(-60), updatedAt: iso(-2) },
];
const leads = ['New', 'Contacted', 'Negotiation'].map((stage, i) => ({ id: `l${i}`, name: `Lead ${i}`, contactName: 'X', contactEmail: 'l@x.com', contactPhone: '1', industry: 'IT', stage, estimatedValue: '5000', notes: '', ownerId: 'f1', assignedTo: 's1', createdAt: iso(-3), updatedAt: iso(-1) }));

let n = 0;
export const story = (o) => ({ id: `st${++n}`, clientId: 'c1', leadId: null, title: 'A task', description: 'Details', assignedTo: 'd1', assignedBy: 'f1', acceptedAt: iso(-3), priority: 'Medium', estimatedEffortHours: 0, actualHoursSpent: '0', dueDate: iso(2), status: 'To Do', progressPercent: 0, person: '', tags: [], recurringTaskId: null, occurrenceDate: null, createdAt: iso(-3), updatedAt: iso(-1), ...o });
export const allStories = [
  story({ id: 'sd1', title: 'Fix the login bug that happens on phones', assignedTo: 'd1', dueDate: iso(-1), status: 'In Progress', progressPercent: 40 }),
  story({ id: 'sd2', title: 'Write release notes', assignedTo: 'd1', dueDate: iso(0.2) }),
  story({ id: 'sd3', title: 'New work waiting to be accepted', assignedTo: 'd1', acceptedAt: null, assignedBy: 'c1', dueDate: iso(3) }),
  story({ id: 'sd4', title: 'Review the API changes', assignedTo: 'd1', status: 'Review' }),
  story({ id: 'ss1', title: 'Razorveda calling report', assignedTo: 's1', recurringTaskId: 'r1', occurrenceDate: today, dueDate: iso(0.3), tags: ['recurring', 'daily'], acceptedAt: iso(0) }),
  story({ id: 'ss2', title: 'Agentix calling', assignedTo: 's1', recurringTaskId: 'r2', occurrenceDate: today, dueDate: iso(0.3), tags: ['recurring', 'daily'], acceptedAt: iso(0) }),
  story({ id: 'ss3', title: 'Call back the three warm leads', assignedTo: 's1', leadId: 'l1', clientId: null, dueDate: iso(1) }),
  story({ id: 'ss4', title: 'Razorveda calling report', assignedTo: 's2', recurringTaskId: 'r1', occurrenceDate: today, dueDate: iso(0.3), tags: ['recurring', 'daily'], acceptedAt: iso(0) }),
  story({ id: 'sd5', title: 'My own daily check-in', assignedTo: 'd1', assignedBy: 'd1', recurringTaskId: 'r9', occurrenceDate: today, dueDate: iso(0.3), tags: ['recurring', 'daily'], acceptedAt: iso(0) }),
  story({ id: 'sd6', title: 'Tidy my notes', assignedTo: 'd1', assignedBy: 'd1' }),
  story({ id: 'sa1', title: 'Month end invoices', assignedTo: 'a1', clientId: 'c1', dueDate: iso(4) }),
  story({ id: 'sa2', title: 'Attendance Marking', assignedTo: 'a1', recurringTaskId: 'r3', occurrenceDate: today, dueDate: iso(0.3), tags: ['recurring', 'daily'], acceptedAt: iso(0) }),
  story({ id: 'sf1', title: 'Plan the Q1 targets', assignedTo: 'f1', clientId: 'c2', assignedBy: 'f1', dueDate: iso(5) }),
  story({ id: 'sc1', title: 'Coordinate the audit', assignedTo: 'c1', dueDate: iso(2) }),
];

const person = (x, o = {}) => ({ id: x.id, name: x.firstName, team: x.team || 'No team set', assigned: 3, open: 2, overdue: 0, missed: 0, review: 0, planned: 2, plannedDone: 1, completed: 1, comments: 1, actions: 2, lastActiveAt: iso(0), health: 'good', reason: '1 of 2 due today done', away: null, otHours: 0, ...o });
const overview = () => ({
  period: 'today', from: iso(-0.5), to: iso(0.5),
  summary: { peopleWorking: 4, peopleActive: 3, planned: 8, plannedDone: 4, completed: 4, overdue: 1, missed: 1, waitingReview: 1, comments: 3, pendingRequests: 1, otHours: 0, awayToday: { leave: [], wfh: [] } },
  teams: [
    { team: 'Sales', people: 3, active: 3, planned: 4, plannedDone: 2, completed: 2, overdue: 0, missed: 1, review: 0, health: 'missed', reason: '1 routine missed' },
    { team: 'Development', people: 1, active: 1, planned: 2, plannedDone: 1, completed: 1, overdue: 1, missed: 0, review: 1, health: 'attention', reason: '1 late' },
  ],
  people: [person(P.dev, { overdue: 1, health: 'attention', reason: '1 late' }), person(P.seller, { missed: 1, health: 'missed', reason: '1 routine missed' }), person(P.seller2), person(P.lead)],
  review: [{ storyId: 'sd4', title: 'Review the API changes', clientId: 'c1', client: 'Hot Co', assignee: 'Dee', team: 'Development', waitingDays: 2 }],
  recentComments: [{ id: 'cm1', storyId: 'sd1', author: 'Dee', body: 'Pushed a fix, please check', storyTitle: 'Fix the login bug', clientId: 'c1', client: 'Hot Co', at: iso(-0.1) }],
  missedRoutines: [{ title: 'Razorveda calling report', date: ist(-1), people: ['Megha'], storyIds: ['ss4'] }],
});

const salesReports = [
  { id: 'r1', storyId: 'ss1', storyTitle: 'Razorveda calling report', userId: 's1', userName: 'Akruti', reportDate: today, product: 'razorveda', calls: 147, connected: 8, followUps: 3, orders: 5, orderValue: '10348.00', demosBooked: null, demosDone: null, targetValue: null, reason: null },
  { id: 'r2', storyId: null, storyTitle: null, userId: 'l1', userName: 'Lena', reportDate: today, product: 'razorveda', calls: 700, connected: 40, followUps: 45, orders: 13, orderValue: '45000.00', demosBooked: null, demosDone: null, targetValue: null, reason: 'Low stock on two items' },
];

const hoursAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString();
/** The Lead Desk, kept in memory for one test: it behaves like the server (frequency +1 on every touch, time stamped when saved). */
function makeDesk() {
  const lead = (o) => ({ id: `L${++n}`, name: 'Lead', phone: '9800000000', phoneKey: '9800000000', altPhone: null, email: null, company: null, source: 'Meta', campaign: null, formAnswers: null, receivedOn: ist(-3), ownerId: 'p1', ownerName: 'Pooja', status: 'Trying to Connect', temperature: 'Cold', nextFollowUpAt: null, nextAction: null, demoAt: null, demoById: null, demoByName: null, nextStep: null, attemptsSinceConnect: 0, frequency: 0, connectedCount: 0, lastTouchAt: null, lastOutcome: null, wonAt: null, createdAt: hoursAgo(72), updatedAt: hoursAgo(1), ...o });
  const leads = [
    lead({ id: 'dl1', name: 'Overdue Ravi', company: 'Ravi Traders', phone: '9811111111', phoneKey: '9811111111', status: 'Interested', nextStep: 'Get them to book a demo', temperature: 'Hot', frequency: 4, connectedCount: 2, lastTouchAt: hoursAgo(30), lastOutcome: 'Connected', nextFollowUpAt: hoursAgo(5), formAnswers: 'Leads/month: 200 | Uses: excel' }),
    lead({ id: 'dl2', name: 'Today Sunita', phone: '9822222222', phoneKey: '9822222222', status: 'Demo Booked', temperature: 'Warm', frequency: 2, lastTouchAt: hoursAgo(20), demoAt: new Date(Date.now() + 30 * 60e3).toISOString(), demoById: 'v1', demoByName: 'Vital', nextStep: 'Confirm the demo before it starts', nextFollowUpAt: new Date(Date.now() + 10 * 60e3).toISOString() }),
    lead({ id: 'dl3', name: 'Never Called', phone: '9833333333', phoneKey: '9833333333', status: 'New', temperature: null, frequency: 0, receivedOn: ist(0) }),
    lead({ id: 'dl4', name: 'Later Mohan', phone: '9844444444', phoneKey: '9844444444', status: 'Interested', nextStep: 'Share details or price on WhatsApp', frequency: 1, lastTouchAt: hoursAgo(10), nextFollowUpAt: new Date(Date.now() + 3 * 86400e3).toISOString() }),
    lead({ id: 'dl5', name: 'Monika Lead', ownerId: 'l1', ownerName: 'Lena', phone: '9855555555', phoneKey: '9855555555', status: 'Trying to Connect', frequency: 3, lastTouchAt: hoursAgo(100), nextFollowUpAt: hoursAgo(50), source: 'Instant Form' }),
    lead({ id: 'dl7', name: 'Passed Priya', phone: '9877777777', phoneKey: '9877777777', status: 'Demo Booked', temperature: 'Hot', frequency: 5, lastTouchAt: hoursAgo(26), demoAt: hoursAgo(2), demoById: 'k1', demoByName: 'Kunal Mishra', nextStep: 'Confirm the demo before it starts', nextFollowUpAt: hoursAgo(3) }),
    lead({ id: 'dl8', name: 'Silent Nikhil', phone: '9888888888', phoneKey: '9888888888', status: 'Trying to Connect', temperature: 'Warm', frequency: 4, attemptsSinceConnect: 3, lastTouchAt: hoursAgo(5), lastOutcome: 'No answer', nextStep: 'Call again', nextFollowUpAt: new Date(Date.now() + 3 * 3600e3).toISOString() }),
    lead({ id: 'dl9', name: 'Unowned Uma', phone: '9899999999', phoneKey: '9899999999', ownerId: null, ownerName: null, status: 'New', temperature: null, frequency: 0, receivedOn: ist(0) }),
    lead({ id: 'dl6', name: 'Won Anita', phone: '9866666666', phoneKey: '9866666666', status: 'Won', temperature: 'Hot', frequency: 6, lastTouchAt: hoursAgo(80) }),
  ];
  const acts = [
    { id: 'da1', leadId: 'dl1', userId: 'p1', userName: 'Pooja', at: hoursAgo(30), kind: 'call', outcome: 'Connected', note: 'Wants a demo next week, send details on WhatsApp', statusAfter: 'Interested', temperatureAfter: 'Hot', nextFollowUpAt: hoursAgo(5), source: 'app' },
    { id: 'da2', leadId: 'dl1', userId: 'p1', userName: 'Pooja', at: hoursAgo(60), kind: 'import', outcome: null, note: 'ringing', statusAfter: null, temperatureAfter: null, nextFollowUpAt: null, source: 'import' },
    { id: 'da3', leadId: 'dl2', userId: 'p1', userName: 'Pooja', at: hoursAgo(1), kind: 'call', outcome: 'Connected', note: 'Demo fixed', statusAfter: 'Demo Booked', temperatureAfter: 'Warm', nextFollowUpAt: null, source: 'app' },
  ].map((a) => ({ ...a, leadName: leads.find((l) => l.id === a.leadId)?.name }));
  return { leads, acts };
}

/** Answers /api for one signed-in person. `writes` collects every change the page tries to make. */
export function installApi(page, me, { writes = [], reply, desk = makeDesk() } = {}) {
  const deskAllowed = ['founder', 'chief_of_staff'].includes(me.userType) || (me.userType === 'team_lead' && me.team === 'Sales') || me.leadDeskAccess === true;
  const myStories = (all) => {
    const role = me.userType;
    if (role === 'founder' || role === 'chief_of_staff') return all;
    if (role === 'team_lead') return all.filter((s) => s.assignedTo === me.id || users.find((x) => x.id === s.assignedTo)?.team === me.team);
    return all.filter((s) => s.assignedTo === me.id || s.assignedBy === me.id);
  };
  return page.route('**/api/**', (r) => {
    const url = new URL(r.request().url()), p = url.pathname, method = r.request().method();
    const send = (status, body) => r.fulfill({ status, contentType: 'application/json', headers: { date: new Date().toUTCString() }, body: JSON.stringify(body) }); // like the real server, every answer says what time it is
    if (p === '/api/events') return r.abort();
    if (p.startsWith('/api/desk')) {
      if (!deskAllowed) return send(403, { error: 'The Lead Desk is for the Sales team, the Chief of Staff and founders.' });
      const body = method === 'GET' ? null : r.request().postDataJSON?.();
      if (method !== 'GET') writes.push({ method, p, body });
      let m;
      if (p === '/api/desk/calendar') return send(200, { connected: true });
      if (p === '/api/desk/assign' && method === 'POST') {
        if (!['founder', 'chief_of_staff', 'team_lead'].includes(me.userType)) return send(403, { error: 'Only founders, the Chief of Staff and team leads can assign leads.' });
        const owner = users.find((x) => x.id === body.ownerId); let changed = 0;
        for (const id of body.ids) { const l = desk.leads.find((x) => x.id === id); if (l && l.ownerId !== (owner?.id ?? null)) { l.ownerId = owner?.id ?? null; l.ownerName = owner ? `${owner.firstName} ${owner.lastName}`.trim() : null; changed++; desk.acts.unshift({ id: `A${++n}`, leadId: id, userId: me.id, userName: me.firstName, at: new Date().toISOString(), kind: 'assign', note: `Assigned to ${l.ownerName}`, source: 'app', leadName: l.name }); } }
        return send(200, { changed });
      }
      if (p === '/api/desk/leads' && method === 'GET') return send(200, desk.leads);
      if (p === '/api/desk/leads' && method === 'POST') {
        const key = String(body.phone).replace(/\D/g, '').slice(-10);
        const dup = desk.leads.find((l) => l.phoneKey === key);
        if (dup) return send(409, { error: `This number is already in the Lead Desk as "${dup.name}".`, existingId: dup.id });
        const l = { id: `L${++n}`, ...body, phoneKey: key, status: 'New', frequency: 0, connectedCount: 0, lastTouchAt: null, nextFollowUpAt: null, ownerName: users.find((x) => x.id === body.ownerId)?.firstName ?? null, receivedOn: ist(0), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
        desk.leads.unshift(l); return send(201, l);
      }
      if ((m = p.match(/^\/api\/desk\/leads\/([^/]+)\/activity$/)) && method === 'POST') {
        const l = desk.leads.find((x) => x.id === m[1]);
        const status = body.status || (l.status === 'New' ? 'Trying to Connect' : l.status);
        const closed = ['Won', 'Not Interested'].includes(status);
        if (!body.outcome && !body.note) return send(400, { error: 'Pick what happened or write a note' });
        if (status === 'Demo Booked') {
          if (!body.demoAt || new Date(body.demoAt).getTime() <= Date.now()) return send(400, { error: 'A booked demo needs its exact date and time, in the future.' });
          if (!['v1', 'k1', 'so1'].includes(body.demoById)) return send(400, { error: 'A demo is given by Vital or Kunal Mishra. Choose one of them.' });
        }
        if (!closed && !body.nextStep) return send(400, { error: 'Choose what the next contact is for.' });
        if (!closed && !body.nextFollowUpAt) return send(400, { error: 'Pick the next follow-up date and time.' });
        const at = new Date().toISOString();
        const a = { id: `A${++n}`, leadId: l.id, userId: me.id, userName: me.firstName, at, kind: body.kind, outcome: body.outcome, note: body.note, statusAfter: status, temperatureAfter: body.temperature, nextFollowUpAt: closed ? null : body.nextFollowUpAt, source: 'app', leadName: l.name };
        desk.acts.unshift(a);
        const host = users.find((x) => x.id === body.demoById);
        if (status === 'Demo Booked') Object.assign(l, { demoAt: body.demoAt, demoById: body.demoById, demoByName: host ? `${host.firstName} ${host.lastName}`.trim() : null });
        Object.assign(l, { nextStep: closed ? null : body.nextStep, attemptsSinceConnect: body.outcome === 'Connected' ? 0 : ['No answer', 'Busy', 'Switched off', 'Not reachable', 'Call cut'].includes(body.outcome) ? l.attemptsSinceConnect + 1 : l.attemptsSinceConnect });
        Object.assign(l, { status, temperature: body.temperature ?? l.temperature, nextFollowUpAt: a.nextFollowUpAt, frequency: l.frequency + 1, connectedCount: l.connectedCount + (body.outcome === 'Connected' ? 1 : 0), lastTouchAt: at, lastOutcome: body.outcome ?? l.lastOutcome, updatedAt: at });
        let calendar = { status: 'off' };
        if (status === 'Demo Booked') { l.demoEventLink = 'https://calendar.google.com/event?eid=demo' + l.id; calendar = { status: 'added' }; }
        return send(201, { lead: l, activity: a, calendar });
      }
      if ((m = p.match(/^\/api\/desk\/leads\/([^/]+)$/))) {
        const l = desk.leads.find((x) => x.id === m[1]);
        if (!l) return send(404, { error: 'Lead not found' });
        if (method === 'GET') return send(200, { lead: l, activities: desk.acts.filter((a) => a.leadId === l.id).sort((a, b) => b.at.localeCompare(a.at)) });
        if (method === 'PATCH') { Object.assign(l, body); return send(200, l); }
        if (method === 'DELETE') { desk.leads.splice(desk.leads.indexOf(l), 1); return send(204, null); }
      }
      if (p === '/api/desk/activity') { const from = url.searchParams.get('from'), to = url.searchParams.get('to'); return send(200, desk.acts.filter((a) => a.kind !== 'import' && ist((new Date(a.at).getTime() - Date.now()) / 86400e3) >= from && ist((new Date(a.at).getTime() - Date.now()) / 86400e3) <= to)); }
      if (p === '/api/desk/imports') return send(200, []);
      if (p === '/api/desk/import' && method === 'POST') {
        const have = new Set(desk.leads.map((l) => l.phoneKey)); const seen = new Set(); let added = 0, dup = 0, skipped = 0;
        for (const l of body.leads) { const k = l.phoneKey; if (!k) skipped++; else if (have.has(k) || seen.has(k)) dup++; else { seen.add(k); added++; if (!body.dryRun) desk.leads.push({ id: `L${++n}`, name: l.name, phone: l.phone, phoneKey: k, source: l.source, status: l.status, temperature: l.temperature, ownerName: l.ownerName, ownerId: null, frequency: l.frequency, connectedCount: 0, lastTouchAt: null, nextFollowUpAt: null, receivedOn: l.receivedOn, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }); } }
        return send(body.dryRun ? 200 : 201, { rows: body.leads.length, added, duplicates: dup, skipped, dryRun: body.dryRun === true });
      }
      return send(404, { error: 'not mocked' });
    }
    if (method !== 'GET') {
      writes.push({ method, p, body: r.request().postDataJSON?.() });
      const out = reply?.(p, method);
      return out ? send(out.status, out.body) : send(200, { id: 'new' });
    }
    if (p === '/api/auth/user') return send(200, me);
    if (p === '/api/users') return send(200, users);
    if (p === '/api/clients') return send(200, clients);
    if (/^\/api\/clients\/c\d$/.test(p)) return send(200, clients.find((c) => p.endsWith(c.id)) || clients[0]);
    if (p === '/api/leads') return send(200, leads);
    if (p === '/api/stories') return send(200, myStories(allStories));
    if (/^\/api\/stories\/[a-z0-9]+$/.test(p)) return send(200, allStories.find((s) => p.endsWith('/' + s.id)) || {});
    if (p.endsWith('/sales-report')) return send(200, null);
    if (p === '/api/overview') return me.userType === 'founder' || me.userType === 'chief_of_staff' || me.userType === 'team_lead' ? send(200, overview()) : send(403, { error: 'no' });
    if (p === '/api/sales/mine') {
      const mine = salesReports.filter((x) => x.userId === me.id);
      const pend = allStories.filter((s) => s.assignedTo === me.id && s.recurringTaskId && s.title.includes('calling') && !mine.some((x) => x.storyId === s.id)).map((s) => ({ storyId: s.id, title: s.title, userId: me.id, userName: me.firstName, occurrenceDate: s.occurrenceDate, status: s.status }));
      return send(200, { reports: mine, pending: pend });
    }
    if (p === '/api/sales/summary') {
      const from = url.searchParams.get('from'), to = url.searchParams.get('to');
      const ok = ['founder', 'chief_of_staff', 'accountant'].includes(me.userType) || (me.userType === 'team_lead' && me.team === 'Sales');
      return ok ? send(200, { from, to, leadIds: ['l1'], people: [P.seller, P.seller2, P.lead].map((x) => ({ id: x.id, name: x.firstName })), reports: salesReports.filter((x) => x.reportDate >= from && x.reportDate <= to), pending: [] }) : send(403, { error: 'no' });
    }
    if (p.startsWith('/api/notifications')) return send(200, { items: [], unread: 0 });
    if (p === '/api/announcements') return send(200, [{ id: 'a1', title: 'Holiday', content: 'Office closed on Friday', priority: 'normal', createdBy: 'f1', createdAt: iso(-1), updatedAt: iso(-1), isActive: true, isPinned: false, postedBy: 'Fiona', body: 'Office closed on Friday' }]);
    if (p === '/api/revenue-targets') return send(200, []);
    if (p === '/api/recurring-tasks') return send(200, [
      { id: 'r1', clientId: 'c1', leadId: null, title: 'Razorveda calling report', repeat: 'daily', active: true, assigneeIds: ['s1', 's2'], team: null, excludeIds: [], createdBy: 'f1', startDate: ist(-9), description: '', dueTime: null, priority: 'Medium', weekdays: null, weekday: null, monthDay: null },
      { id: 'r9', clientId: 'c1', leadId: null, title: 'My own daily check-in', repeat: 'daily', active: true, assigneeIds: ['d1'], team: null, excludeIds: [], createdBy: 'd1', startDate: ist(-9), description: '', dueTime: null, priority: 'Medium', weekdays: null, weekday: null, monthDay: null },
      { id: 'r2', clientId: 'c1', leadId: null, title: 'Agentix calling', repeat: 'daily', active: true, assigneeIds: ['s1'], team: null, excludeIds: [], createdBy: 'f1', startDate: ist(-9), description: '', dueTime: null, priority: 'Medium', weekdays: null, weekday: null, monthDay: null },
    ]);
    if (p === '/api/requests') return send(200, []);
    if (p === '/api/mentions') return send(200, []);
    if (p === '/api/activity') return send(200, []);
    if (p.startsWith('/api/salary') || p.startsWith('/api/incentives')) return send(200, []);
    if (p.endsWith('/comments') || p.endsWith('/emails')) return send(200, []);
    return send(200, []);
  });
}

/** Serves the built client (npm run build first) on a free port. */
export async function serveBuild() {
  const ROOT = path.resolve('dist/public');
  const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
  const server = http.createServer((req, res) => {
    let f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(ROOT, 'index.html');
    res.setHeader('content-type', MIME[path.extname(f)] || 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, r));
  return { base: `http://localhost:${server.address().port}`, close: () => server.close() };
}
