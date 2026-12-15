// The Sales dashboard and the daily-numbers form in the browser, with a mocked API and made-up people.
// npm run build, then: node e2e/sales-ui.test.mjs [screenshot folder]
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('dist/public');
const SHOTS = process.argv[2];
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  res.setHeader('content-type', MIME[path.extname(p)] || 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}`;

const ist = (offset = 0) => new Date(Date.now() + 5.5 * 3600e3 + offset * 86400e3).toISOString().slice(0, 10);
const today = ist(), yesterday = ist(-1);
const u = (id, firstName, userType, team) => ({ id, firstName, lastName: '', email: `${id}@example.com`, userType, role: 'editor', team, workPattern: 'mon-sat' });
const founder = u('f1', 'Fiona', 'founder', null), accountant = u('a1', 'Asha', 'accountant', 'Accounts'), lead = u('l1', 'Lena', 'team_lead', 'Sales'),
  akruti = u('s1', 'Akruti', 'employee', 'Sales'), megha = u('s2', 'Megha', 'employee', 'Sales'), pooja = u('s3', 'Pooja', 'employee', 'Sales'), dev = u('d1', 'Dee', 'employee', 'Development');
const users = [founder, accountant, lead, akruti, megha, pooja, dev];
const rep = (id, who, date, product, o) => ({ id, storyId: 'st-' + id, storyTitle: product + ' calling report', userId: who.id, userName: who.firstName, reportDate: date, product, calls: 0, connected: 0, followUps: 0, orders: 0, orderValue: '0.00', demosBooked: null, demosDone: null, targetValue: null, reason: null, ...o });
const reports = [
  rep('r1', akruti, today, 'razorveda', { calls: 147, connected: 8, followUps: 3, orders: 5, orderValue: '10348.00', reason: 'Customers asked to call back after the festival' }),
  rep('r2', lead, today, 'razorveda', { calls: 700, connected: 40, followUps: 45, orders: 13, orderValue: '45000.00' }),
  rep('r3', pooja, today, 'agentix', { calls: 109, connected: 54, demosBooked: 4, demosDone: 0 }),
  rep('r4', akruti, yesterday, 'razorveda', { calls: 103, connected: 6, followUps: 2, orders: 4, orderValue: '15200.00' }),
];
const salesStory = { id: 'st-s', clientId: 'c1', leadId: null, title: 'Razorveda calling report', description: 'Calls attempted: CD: Order value:', assignedTo: megha.id, person: 'Megha', priority: 'Medium', estimatedEffortHours: 0, actualHoursSpent: '0', dueDate: new Date().toISOString(), status: 'To Do', progressPercent: 0, tags: ['recurring'], recurringTaskId: 'rule1', occurrenceDate: today, acceptedAt: new Date().toISOString(), assignedBy: founder.id, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
const devStory = { ...salesStory, id: 'st-d', title: 'Fix login', assignedTo: dev.id, recurringTaskId: null, occurrenceDate: null, tags: [] };
const client = { id: 'c1', name: 'Sample Co', industry: 'IT', stage: 'Hot', averageProgress: '0', expectedRevenue: '0', revenueTotal: '0' };

let pass = 0; const fails = [];
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('  ok  ', name); } else { fails.push(name); console.log('  FAIL', name, extra); } };
const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];

async function open(me, route, { width = 1366, height = 800, put } = {}) {
  const asked = [], writes = [];
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message.split('\n')[0]));
  await page.route('**/api/**', (r) => {
    const url = new URL(r.request().url()), p = url.pathname, method = r.request().method();
    if (p === '/api/events') return r.abort();
    if (method !== 'GET') {
      writes.push({ method, p, body: r.request().postDataJSON?.() });
      const out = put?.(p, method) ?? { status: 200, body: { id: 'new' } };
      return r.fulfill({ status: out.status, contentType: 'application/json', body: JSON.stringify(out.body) });
    }
    let body = [];
    if (p === '/api/auth/user') body = me;
    else if (p === '/api/users') body = users;
    else if (p === '/api/clients') body = [client];
    else if (p === '/api/stories') body = [salesStory, devStory];
    else if (/^\/api\/stories\/st-[sd]$/.test(p)) body = p.endsWith('s') ? salesStory : devStory;
    else if (p.endsWith('/sales-report')) body = null;
    else if (p.startsWith('/api/notifications')) body = { items: [], unread: 0 };
    else if (p === '/api/sales/summary') {
      const from = url.searchParams.get('from'), to = url.searchParams.get('to');
      asked.push({ from, to });
      body = { from, to, leadIds: ['l1'], people: [akruti, megha, pooja, lead].map((x) => ({ id: x.id, name: x.firstName })), reports: reports.filter((x) => x.reportDate >= from && x.reportDate <= to),
        pending: from <= today && today <= to ? [{ storyId: 'st-s', title: 'Razorveda calling report', userId: megha.id, userName: 'Megha', occurrenceDate: today, status: 'Done' }] : [] };
    }
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(BASE + route);
  return { page, asked, writes };
}

for (const [vp, width, height] of [['desktop', 1366, 900], ['phone', 390, 844]]) {
  console.log(`\n== dashboard (${vp})`);
  const { page, asked } = await open(founder, '/sales', { width, height });
  await page.getByTestId('tile-revenue').waitFor();
  const shot = async (n) => { if (SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: path.join(SHOTS, `${vp}-${n}.png`), fullPage: true }); } };
  ok((await page.getByTestId('tile-revenue').innerText()).includes('₹45,000'), "today's revenue is the team lead's total (not lead + members)", await page.getByTestId('tile-revenue').innerText());
  ok((await page.getByTestId('tile-orders').innerText()).includes('13'), 'orders');
  ok((await page.getByTestId('tile-calls').innerText()).includes('809'), 'calls');
  ok((await page.getByTestId('tile-revenue').innerText()).includes('vs yesterday'), 'compared with yesterday');
  ok(/Lena[\s\S]*Akruti/.test(await page.getByTestId('sales-people').innerText()), 'best seller first');
  ok((await page.getByTestId('sales-demos').innerText()).includes('4'), 'demos shown');
  ok((await page.getByTestId('sales-mismatch').innerText()).includes('₹45,000') && (await page.getByTestId('sales-mismatch').innerText()).includes('₹10,348'), 'a gap between the team report and the members is shown');
  ok((await page.getByTestId('team-total-badge').count()) === 1, 'the lead line is marked as the team total');
  ok((await page.getByTestId('sales-silent').innerText()).includes('Megha'), 'who has not filed is named');
  ok((await page.getByTestId('sales-pending').innerText()).includes('marked Done'), 'done-without-numbers is flagged');
  ok((await page.getByTestId('sales-reasons').innerText()).includes('festival'), 'reasons shown');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll');
  await shot('today');
  await page.getByTestId('person-Akruti').getByRole('button').first().click();
  ok((await page.getByTestId('daily-Akruti').innerText()).includes('10,348'), 'opening a person lists their days');

  await page.getByTestId('period-week').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=tile-revenue]')?.textContent?.includes('60,200'));
  ok(true, 'this week adds yesterday too (₹45,000 + ₹15,200)');
  ok((await page.getByTestId('sales-chart').count()) === 1, 'chart for a range');
  await shot('week');
  await page.getByTestId('period-custom').click();
  await page.getByTestId('custom-from').fill(yesterday);
  await page.getByTestId('custom-to').fill(yesterday);
  await page.waitForFunction(() => document.querySelector('[data-testid=tile-revenue]')?.textContent?.includes('15,200'));
  ok(asked.some((a) => a.from === yesterday && a.to === yesterday), 'custom dates are asked for exactly');
  await page.context().close();
}

console.log('\n== who may open it');
for (const [me, label, expect] of [[accountant, 'accountant', true], [lead, 'Sales team lead', true], [akruti, 'seller', false], [dev, 'other employee', false]]) {
  const { page } = await open(me, '/sales');
  await page.waitForTimeout(900);
  const sees = (await page.getByTestId('sales-page').count()) === 1;
  const menu = (await page.getByRole('link', { name: 'Sales', exact: true }).count()) > 0;
  ok(sees === expect && menu === expect, `${label}: page ${expect ? 'opens' : 'is blocked'} and the menu item matches`, `page=${sees} menu=${menu}`);
  await page.context().close();
}

console.log('\n== daily numbers form');
{
  const { page, writes } = await open(megha, '/global-kanban?story=st-s');
  await page.getByTestId('sales-form').waitFor();
  ok((await page.getByTestId('tab-numbers').count()) === 1, 'Sales story has the Daily numbers tab, opened first');
  ok((await page.getByTestId('sales-product').inputValue()) === 'razorveda' && (await page.getByTestId('sales-date').inputValue()) === today, 'product and day filled in');
  await page.getByTestId('sales-save').click();
  await page.waitForTimeout(300);
  ok(writes.length === 1, 'save sends the (still empty) form and lets the server explain');
  await page.getByTestId('sales-calls').fill('147');
  await page.getByTestId('sales-orderValue').fill('10,348');
  await page.getByTestId('sales-orders').fill('5');
  await page.getByTestId('sales-product').selectOption('agentix');
  ok((await page.getByTestId('sales-demosBooked').count()) === 1, 'Agentix shows the demo boxes');
  await page.getByTestId('sales-product').selectOption('razorveda');
  await page.getByTestId('sales-save').click();
  await page.waitForTimeout(300);
  const put = writes.at(-1);
  ok(put.method === 'PUT' && put.p === '/api/stories/st-s/sales-report' && put.body.calls === '147' && put.body.orderValue === '10,348' && put.body.reportDate === today, 'sends the numbers', JSON.stringify(put));
  await page.context().close();
}
{
  const { page } = await open(megha, '/global-kanban?story=st-s', { put: () => ({ status: 409, body: { error: 'Numbers for this person, product and day are already filed on another story.' } }) });
  await page.getByTestId('sales-form').waitFor();
  await page.getByTestId('sales-calls').fill('10');
  await page.getByTestId('sales-save').click();
  await page.getByTestId('sales-error').waitFor();
  ok((await page.getByTestId('sales-error').innerText()).includes('already filed'), 'a refusal is shown next to the button');
  await page.context().close();
}
{
  const { page } = await open(dev, '/global-kanban?story=st-d');
  await page.getByRole('dialog').waitFor();
  await page.waitForTimeout(600);
  ok((await page.getByTestId('tab-numbers').count()) === 0, 'no Daily numbers tab on other teams stories');
  await page.context().close();
}

ok(errors.length === 0, 'no page errors', errors.join(' | '));
await browser.close(); server.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
