// Tasks on leads in the browser, with a mocked API.   npm run build, then: node e2e/lead-ui.test.mjs [screenshot folder]
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import * as F from './fixtures.mjs';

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

const me = F.users[0];
const day = (n) => new Date(Date.now() + n * 86400000).toISOString();
const leadStory = { ...F.stories[0], id: 'ls1', clientId: null, leadId: 'l0', title: 'Send the proposal to Lead 0', status: 'To Do', assignedTo: me.id, assignedBy: me.id, acceptedAt: day(-1), dueDate: day(-1), recurringTaskId: null };
const stories = [...F.stories, leadStory];
const writes = [];
function api(url, method, body) {
  const p = new URL(url).pathname;
  if (method !== 'GET') { writes.push({ method, p, body }); return p.endsWith('convert-to-client') ? { id: 'c1' } : { ok: true, id: 'new' }; }
  if (p === '/api/auth/user') return me;
  if (p === '/api/users') return F.users;
  if (p === '/api/clients') return F.clients;
  if (p === '/api/clients/c1') return F.clients[0];
  if (p === '/api/leads') return F.leads;
  if (p === '/api/stories') return stories;
  if (p === '/api/stories/ls1') return leadStory;
  return [];
}

let pass = 0; const fails = [];
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('  ok  ', name); } else { fails.push(name); console.log('  FAIL', name, extra); } };
const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];

for (const [vp, width, height] of [['phone', 390, 844], ['desktop', 1366, 768]]) {
  console.log(`\n== ${vp}`);
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(`${vp}: ${e.message.split('\n')[0]}`));
  await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(api(r.request().url(), r.request().method(), r.request().postDataJSON?.())) }));
  await page.route(/\/api\/events/, (r) => r.abort());
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${vp}-${name}.png`) }); };
  const text = async () => page.locator('main').innerText();
  const noSideScroll = async (name) => ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${name}: no sideways scroll`);

  await page.goto(`${BASE}/leads`);
  const button = page.getByTestId('lead-tasks-l0');
  await button.waitFor();
  ok(/1 open task · 1 overdue/.test(await button.innerText()), 'lead list shows open and overdue tasks', await button.innerText());
  await noSideScroll('leads'); await shot('leads');
  await button.click();
  await page.getByTestId('lead-task-summary').waitFor();
  ok(page.url().endsWith('/leads/l0'), 'opens the lead page');
  ok((await text()).includes('Send the proposal to Lead 0'), 'its task is on the board');
  ok(!(await text()).includes(F.stories[0].title + '\n'), 'client stories are not on it');
  await noSideScroll('lead page'); await shot('lead-page');

  await page.getByTestId('button-add-story').click();
  ok((await page.getByTestId('select-story-client').innerText()).includes('Lead 0'), 'Add Story has the lead chosen');
  await page.getByTestId('input-story-title').fill('Book the demo');
  await shot('add-story');
  await page.getByTestId('button-create-story').click();
  await page.waitForTimeout(400);
  const created = writes.filter((w) => w.p === '/api/stories').pop();
  ok(created?.body?.leadId === 'l0' && created.body.clientId === null, 'saves it on the lead', JSON.stringify(created?.body));

  await page.goto(`${BASE}/leads/l0`);
  await page.getByText('Send the proposal to Lead 0').first().click();
  await page.getByRole('dialog').waitFor();
  ok(/Lead:\s*Lead 0/.test(await page.getByRole('dialog').innerText()), 'story window says which lead');
  await page.keyboard.press('Escape');

  await page.goto(`${BASE}/leads/l0`);
  await page.getByTestId('button-edit-lead').click();
  await page.getByRole('dialog').waitFor();
  ok((await page.locator('#lead-name').inputValue()) === 'Lead 0', 'Edit Lead opens the lead window');

  await page.goto(`${BASE}/global-kanban?board=me`);
  await page.getByTestId('board-title').waitFor();
  await page.getByRole('tab', { name: /^To Do/ }).click();
  ok((await text()).includes('Lead: Lead 0'), 'My Work shows the lead name');
  await shot('my-work');

  await page.goto(`${BASE}/global-kanban?story=ls1`);
  await page.getByRole('dialog').waitFor();
  ok(/Lead:\s*Lead 0/.test(await page.getByRole('dialog').innerText()), 'dashboard link opens the task with its lead');

  await page.goto(`${BASE}/leads/l0`);
  await page.getByTestId('button-convert-lead').click();
  await page.locator('#convert-industry').selectOption('SaaS');
  await page.getByRole('dialog').getByRole('button', { name: 'Convert to Client' }).click();
  await page.waitForURL(/\/clients\/c1$/);
  const conv = writes.filter((w) => w.p === '/api/leads/l0/convert-to-client').pop();
  ok(conv?.body?.name === 'Lead 0', 'convert uses the one server call and opens the client');
  ok(!writes.some((w) => w.method === 'DELETE'), 'convert deletes nothing from the browser');
  await page.context().close();
}

ok(errors.length === 0, 'no page errors', errors.join(' | '));
await browser.close(); server.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
