// Story window layout check with made-up data only: serves the built client and answers /api with fixtures
// (no server, no database, no real people). Run (after npm run build): node e2e/story-layout.test.mjs <outdir>
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const out = process.argv[2] || '.';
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

const iso = (d) => new Date(Date.now() + d * 86400000).toISOString();
const me = { id: 'u1', firstName: 'Test', lastName: 'Person', email: 'test@example.com', userType: 'employee', role: 'editor', team: 'Sales' };
const client = { id: 'c1', name: 'Sample Spa', ownerId: 'u1', industry: 'Spa', stage: 'Hot', averageProgress: '0', expectedRevenue: '0', revenueTotal: '0', createdAt: iso(-5), updatedAt: iso(-1) };
const desc = 'Sample GMB profile optimizations and many platform directories.\n' + ['Google Business Profile = Done', 'Bing Places = Done', 'Apple Business Connect = progress', 'Facebook Page = Done', 'Instagram Business = Done', 'LinkedIn Company Page = progress', 'Pinterest Business =', 'YouTube channel videos = Done', 'Justdial (free listing) = Done', 'Sulekha (free listing) =', 'Foursquare =', 'Yelp =', 'Cylex India =', 'Hotfrog India ='].join('\n');
const story = { id: 's1', clientId: 'c1', title: 'Sample GMB Profile', description: desc, assignedTo: 'u1', person: 'Test Person', priority: 'Medium', estimatedEffortHours: 0, actualHoursSpent: '0', dueDate: iso(1), status: 'In Progress', progressPercent: 35, tags: ['recurring', 'daily'], createdAt: iso(-1), updatedAt: iso(-1), recurringTaskId: 'r1', occurrenceDate: '2026-12-09' };
const comments = Array.from({ length: 6 }, (_, i) => ({ id: 'cm' + i, storyId: 's1', authorId: 'u1', authorName: 'Test Person', body: `Update ${i + 1}: listed on directory ${i + 1}, waiting for verification.`, isSystem: false, createdAt: iso(-1 + i * 0.01) }));
const rule = { id: 'r1', title: 'Sample GMB Profile', description: '', priority: 'Medium', repeat: 'weekly', weekday: 3, weekdays: [3], monthDay: null, dueTime: null, startDate: '2026-12-01', endDate: null, active: true, clientId: 'c1', leadId: null, assigneeIds: ['u1'], team: null, excludeIds: [], createdBy: 'u1' };
const calls = [];
const api = (p) => {
  if (p === '/api/recurring-tasks') return [rule];
  if (p === '/api/auth/user') return me;
  if (p === '/api/users') return [me];
  if (p === '/api/clients') return [client];
  if (p === '/api/stories') return [story];
  if (p === '/api/stories/s1') return story;
  if (p === '/api/stories/s1/comments') return comments;
  if (p.startsWith('/api/notifications')) return { items: [], unread: 0 };
  return [];
};


let pass = 0; const fails = [];
const ok = (c, n, x = '') => { if (c) { pass++; } else { fails.push(n); console.log('FAIL', n, x); } };
const b = await chromium.launch({ channel: 'chrome' });
for (const [name, w, h] of [['laptop', 1366, 768], ['phone', 390, 844]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  await ctx.route('**/api/**', (route) => {
    const req = route.request(); const p = new URL(req.url()).pathname;
    if (p === '/api/events') return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: 'retry: 600000\n\n' });
    if (req.method() !== 'GET') { calls.push(`${req.method()} ${p} ${req.postData() || ''}`); return route.fulfill({ status: p.startsWith('/api/comments') && req.method() === 'DELETE' ? 204 : 200, contentType: 'application/json', body: req.method() === 'DELETE' ? '' : JSON.stringify({ task: rule, removed: 1, ...comments[0] }) }); }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(api(p)) });
  });
  const pg = await ctx.newPage();
  await pg.goto(BASE + '/global-kanban'); await pg.waitForTimeout(2500);
  await pg.getByText('Sample GMB Profile').first().click(); await pg.waitForTimeout(1500);
  if (name === 'phone') { await pg.getByTestId('button-toggle-meta').click(); await pg.waitForTimeout(300); }
  const rc = pg.getByTestId('repeat-controls');
  await rc.scrollIntoViewIfNeeded();
  ok(await rc.isVisible(), `${name}: repeat controls shown`);
  for (const id of ['repeat-toggle', 'repeat-edit', 'repeat-delete-copy', 'repeat-delete']) ok(await pg.getByTestId(id).isVisible(), `${name}: ${id} is visible`);
  // nothing sticks out sideways
  const over = await rc.evaluate((el) => { const r = el.getBoundingClientRect(); return [...el.querySelectorAll('button')].filter((b) => { const x = b.getBoundingClientRect(); return x.right > r.right + 1 || x.left < r.left - 1; }).length; });
  ok(over === 0, `${name}: no button sticks out of the Repeats box`, String(over));
  const sc = await pg.evaluate(() => { const els = [...document.querySelectorAll('[role=dialog] *')].filter((e) => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX !== 'visible' && getComputedStyle(e).overflowX !== 'hidden'); return els.length; });
  ok(sc === 0, `${name}: no sideways scrollbar anywhere in the window`, String(sc));
  for (const id of ['repeat-toggle', 'repeat-edit', 'repeat-delete-copy', 'repeat-delete']) { const bb = await pg.getByTestId(id).boundingBox(); ok(bb && bb.height >= 40, `${name}: ${id} is easy to tap`, JSON.stringify(bb)); }
  await pg.screenshot({ path: `${out}/rep-${name}.png` });
  // delete this copy only: asks first
  await pg.getByTestId('repeat-delete-copy').click();
  ok(await pg.getByTestId('repeat-copy-confirm-box').isVisible(), `${name}: deleting one copy asks first`);
  await pg.getByTestId('repeat-delete-copy').click();
  await ctx.close();
  // second visit for the edit dialog and comments
  const ctx2 = await b.newContext({ viewport: { width: w, height: h } });
  await ctx2.route('**/api/**', (route) => {
    const req = route.request(); const p = new URL(req.url()).pathname;
    if (p === '/api/events') return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: 'retry: 600000\n\n' });
    if (req.method() !== 'GET') { calls.push(`${req.method()} ${p} ${req.postData() || ''}`); return route.fulfill({ status: req.method() === 'DELETE' ? 204 : 200, contentType: 'application/json', body: req.method() === 'DELETE' ? '' : JSON.stringify({ task: rule, ...comments[0] }) }); }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(api(p)) });
  });
  const p2 = await ctx2.newPage();
  await p2.goto(BASE + '/global-kanban'); await p2.waitForTimeout(2500);
  await p2.getByText('Sample GMB Profile').first().click(); await p2.waitForTimeout(1500);
  if (name === 'phone') { await p2.getByTestId('button-toggle-meta').click(); await p2.waitForTimeout(300); }
  await p2.getByTestId('repeat-edit').scrollIntoViewIfNeeded(); await p2.getByTestId('repeat-edit').click();
  await p2.getByTestId('repeat-edit-dialog').waitFor(); await p2.waitForTimeout(700);
  const dlg = await p2.getByTestId('repeat-edit-dialog').boundingBox();
  ok(dlg && dlg.x >= 0 && dlg.x + dlg.width <= w + 1 && dlg.y >= 0 && dlg.y + dlg.height <= h + 1, `${name}: the edit dialog fits the screen`, JSON.stringify(dlg));
  ok(await p2.getByTestId('repeat-one-time').count() === 0, `${name}: no separate stop-repeating button`);
  await p2.getByTestId('repeat-edit-kind').selectOption('once');
  ok(await p2.getByTestId('repeat-edit-once-note').isVisible() && (await p2.getByTestId('repeat-edit-save').innerText()).includes('Make one-time'), `${name}: one-time is a choice inside Edit repeat`);
  await p2.getByTestId('repeat-edit-save').click(); await p2.waitForTimeout(500);
  ok(calls.some((c) => c.startsWith('POST /api/recurring-tasks/r1/make-one-time') && c.includes('"storyId":"s1"')), `${name}: one-time is sent`, calls.join(' | '));
  await p2.goto(BASE + '/global-kanban'); await p2.waitForTimeout(2500);
  await p2.getByText('Sample GMB Profile').first().click(); await p2.waitForTimeout(1500);
  if (name === 'phone') { await p2.getByTestId('button-toggle-meta').click(); await p2.waitForTimeout(300); }
  await p2.getByTestId('repeat-edit').scrollIntoViewIfNeeded(); await p2.getByTestId('repeat-edit').click(); await p2.waitForTimeout(700);
  await p2.getByTestId('repeat-edit-kind').selectOption('monthly');
  await p2.getByTestId('repeat-edit-save').click(); await p2.waitForTimeout(500);
  ok(calls.some((c) => c.startsWith('PATCH /api/recurring-tasks/r1') && c.includes('"repeat":"monthly"') && c.includes('"monthDay":1')), `${name}: the changed repeat is saved`, calls.join(' | '));
  await p2.screenshot({ path: `${out}/repedit-${name}.png` });
  await ctx2.close();
}
// comments: edit and delete
for (const [name, w, h] of [['laptop', 1366, 768], ['phone', 390, 844]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  await ctx.route('**/api/**', (route) => {
    const req = route.request(); const p = new URL(req.url()).pathname;
    if (p === '/api/events') return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: 'retry: 600000\n\n' });
    if (req.method() !== 'GET') { calls.push(`${req.method()} ${p} ${req.postData() || ''}`); return route.fulfill({ status: req.method() === 'DELETE' ? 204 : 200, contentType: 'application/json', body: req.method() === 'DELETE' ? '' : JSON.stringify({ ...comments[0] }) }); }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(api(p)) });
  });
  const pg = await ctx.newPage();
  await pg.goto(BASE + '/global-kanban'); await pg.waitForTimeout(2500);
  await pg.getByText('Sample GMB Profile').first().click(); await pg.waitForTimeout(1500);
  const ed = pg.getByTestId('edit-comment-cm0'); await ed.scrollIntoViewIfNeeded();
  ok(await ed.isVisible() && (await ed.boundingBox()).height >= 38, `${name}: own comment has an Edit button you can tap`);
  await ed.click();
  await pg.getByTestId('input-edit-comment').fill('Corrected text');
  await pg.getByTestId('button-save-comment').click(); await pg.waitForTimeout(500);
  ok(calls.some((c) => c.startsWith('PATCH /api/comments/cm0') && c.includes('Corrected text')), `${name}: the corrected comment is sent`, calls.join(' | '));
  await pg.getByTestId('delete-comment-cm1').scrollIntoViewIfNeeded(); await pg.getByTestId('delete-comment-cm1').click();
  ok(await pg.getByTestId('confirm-delete-comment-cm1').isVisible(), `${name}: deleting a comment asks first`);
  await pg.getByTestId('confirm-delete-comment-cm1').click(); await pg.waitForTimeout(400);
  ok(calls.some((c) => c.startsWith('DELETE /api/comments/cm1')), `${name}: the comment delete is sent`);
  await pg.screenshot({ path: `${out}/cedit-${name}.png` });
  await ctx.close();
}
await b.close(); server.close();
console.log(`story edit ui: ${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
