// Adding and managing team members in the browser, with a mocked API and made-up people.
// npm run build, then: node e2e/members-ui.test.mjs
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('dist/public');
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  res.setHeader('content-type', MIME[path.extname(p)] || 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}`;

const u = (id, firstName, userType) => ({ id, firstName, lastName: '', email: `${id}@example.com`, userType, role: 'editor', team: null, workPattern: 'mon-sat', shareholdingPercent: '0' });
const founder = u('f1', 'Fiona', 'founder'), chief = u('c1', 'Cora', 'chief_of_staff'), acc = u('a1', 'Asha', 'accountant'), emp = u('e1', 'Sam', 'employee');
const users = [founder, chief, acc, emp];

let pass = 0; const fails = [];
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('  ok  ', name); } else { fails.push(name); console.log('  FAIL', name, extra); } };
const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];
async function open(me, route, { width = 1366, height = 800, reply } = {}) {
  const writes = [];
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message.split('\n')[0]));
  await page.route('**/api/**', (r) => {
    const p = new URL(r.request().url()).pathname, method = r.request().method();
    if (p === '/api/events') return r.abort();
    if (method !== 'GET') {
      writes.push({ method, p, body: r.request().postDataJSON?.() });
      const out = reply?.(p, method) ?? { status: 200, body: { id: 'new' } };
      return r.fulfill({ status: out.status, contentType: 'application/json', body: JSON.stringify(out.body) });
    }
    const body = p === '/api/auth/user' ? me : p === '/api/users' ? users : p.startsWith('/api/notifications') ? { items: [], unread: 0 } : [];
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(BASE + route);
  return { page, writes };
}
const posts = (w) => w.filter((x) => x.method === 'POST' && x.p === '/api/users');

for (const [vp, width, height] of [['phone', 390, 844], ['desktop', 1366, 800]]) {
  console.log(`\n== add a member (${vp})`);
  const { page, writes } = await open(founder, '/internal', { width, height });
  await page.getByTestId('add-member').click();
  await page.getByTestId('member-submit').click();
  ok(/first name/i.test(await page.getByTestId('member-error').innerText()), 'empty form says what is missing');
  await page.locator('#member-first').fill('Charu');
  await page.getByTestId('member-submit').click();
  ok(/email/i.test(await page.getByTestId('member-error').innerText()), 'missing email is explained');
  await page.locator('#member-email').fill('not-an-email');
  await page.getByTestId('member-submit').click();
  ok(posts(writes).length === 0, 'nothing is sent while incomplete');
  await page.locator('#member-email').fill('charu@example.com');
  await page.getByTestId('member-submit').click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  ok(posts(writes).length === 1 && posts(writes)[0].body.lastName === '', 'a person with one name can be added', JSON.stringify(posts(writes)));
  await page.context().close();
}

console.log('\n== server refusal is shown');
{
  const { page } = await open(founder, '/internal', { reply: () => ({ status: 409, body: { error: 'A team member with this email already exists.' } }) });
  await page.getByTestId('add-member').click();
  await page.locator('#member-first').fill('Sam');
  await page.locator('#member-email').fill('e1@example.com');
  await page.getByTestId('member-submit').click();
  await page.getByTestId('member-error').waitFor();
  ok(/already exists/.test(await page.getByTestId('member-error').innerText()), 'reason shown inside the window');
  await page.context().close();
}

console.log('\n== editing');
{
  const { page, writes } = await open(founder, '/internal');
  await page.getByTestId('edit-user-e1').click();
  await page.getByTestId('save-member').click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  ok(writes.at(-1)?.body.shareholdingPercent === '0', 'founder save works and the window closes');
  ok((await page.getByTestId('user-card-f1').getByLabel('Remove team member').count()) === 0, 'no button to delete yourself');
  await page.context().close();
}
{
  const { page, writes } = await open(chief, '/internal');
  await page.getByTestId('edit-user-e1').click();
  await page.getByTestId('save-member').click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  ok(writes.at(-1)?.method === 'PATCH' && !('shareholdingPercent' in writes.at(-1).body), 'chief of staff save no longer sends shareholding');
  ok((await page.getByTestId('edit-user-f1').count()) === 0, 'chief of staff gets no buttons on a founder');
  await page.getByTestId('add-member').click();
  await page.getByRole('dialog').getByRole('combobox').click();
  ok((await page.getByRole('option', { name: 'Founder' }).count()) === 0, 'chief of staff is not offered the Founder role');
  await page.context().close();
}
{
  const { page } = await open(acc, '/internal');
  await page.getByTestId('user-card-e1').waitFor();
  ok((await page.getByTestId('add-member').count()) === 0 && (await page.getByTestId('edit-user-e1').count()) === 0, 'accountant sees the team without buttons that would be refused');
  await page.context().close();
}

console.log('\n== Settings uses the same window');
{
  const { page, writes } = await open(founder, '/settings');
  await page.getByRole('button', { name: 'Add Member' }).click();
  await page.locator('#member-first').fill('Charu');
  await page.locator('#member-email').fill('charu@example.com');
  await page.getByTestId('member-submit').click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  ok(posts(writes).length === 1, 'added from Settings');
  await page.context().close();
}

ok(errors.length === 0, 'no page errors', errors.join(' | '));
await browser.close(); server.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
